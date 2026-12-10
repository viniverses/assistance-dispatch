using System.Security.Cryptography;
using System.Text;
using AssistanceDispatch.Application.Interfaces;

namespace AssistanceDispatch.Api.Endpoints;

internal sealed record InternalOfferNotice(Guid RequestId, Guid ProviderId, int RoundNumber, decimal RadiusKilometers);

internal sealed record InternalStatusNotice(
    Guid RequestId,
    string Status,
    Guid? ProviderId,
    decimal? FinalAmount,
    string? Currency);

internal sealed record InternalNoProviderNotice(Guid RequestId, DateTimeOffset OccurredAt);

internal static class InternalDispatchEndpoints
{
    private const string WorkerTokenHeader = "X-Dispatch-Worker-Token";

    public static IEndpointRouteBuilder MapInternalDispatchEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/internal/dispatch")
            .ExcludeFromDescription()
            .AddEndpointFilter(async (context, next) =>
            {
                var configuration = context.HttpContext.RequestServices.GetRequiredService<IConfiguration>();
                if (!IsAuthorized(context.HttpContext.Request, configuration))
                {
                    return Results.Unauthorized();
                }

                return await next(context);
            });

        group.MapPost("/offer", async (
            IDispatchNotifier notifier,
            InternalOfferNotice notice,
            CancellationToken ct) =>
        {
            await notifier.NotifyOfferSentAsync(
                notice.RequestId,
                notice.ProviderId,
                notice.RoundNumber,
                notice.RadiusKilometers,
                ct);
            return Results.NoContent();
        });

        group.MapPost("/status", async (
            IDispatchNotifier notifier,
            InternalStatusNotice notice,
            CancellationToken ct) =>
        {
            await notifier.NotifyRequestStatusChangedAsync(
                notice.RequestId,
                notice.Status,
                notice.ProviderId,
                notice.FinalAmount,
                notice.Currency,
                ct);
            return Results.NoContent();
        });

        group.MapPost("/no-provider", async (
            IDispatchNotifier notifier,
            InternalNoProviderNotice notice,
            CancellationToken ct) =>
        {
            await notifier.NotifyOperatorNoProviderFoundAsync(
                notice.RequestId,
                notice.OccurredAt,
                ct);
            return Results.NoContent();
        });

        return app;
    }

    private static bool IsAuthorized(HttpRequest request, IConfiguration configuration)
    {
        var expectedToken = configuration["DispatchWorker:Token"];
        var providedToken = request.Headers[WorkerTokenHeader].ToString();
        if (string.IsNullOrEmpty(expectedToken) || string.IsNullOrEmpty(providedToken))
        {
            return false;
        }

        var expectedBytes = Encoding.UTF8.GetBytes(expectedToken);
        var providedBytes = Encoding.UTF8.GetBytes(providedToken);
        return expectedBytes.Length == providedBytes.Length &&
            CryptographicOperations.FixedTimeEquals(expectedBytes, providedBytes);
    }
}
