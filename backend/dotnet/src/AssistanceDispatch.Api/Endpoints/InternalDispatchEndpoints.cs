using System.Security.Cryptography;
using System.Text;
using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.ValueObjects;
using AssistanceDispatch.Infrastructure.Messaging;

namespace AssistanceDispatch.Api.Endpoints;

internal static class InternalDispatchEndpoints
{
    public static IEndpointRouteBuilder MapInternalDispatchEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup(InternalDispatchConstants.BaseRoute)
            .ExcludeFromDescription()
            .AddEndpointFilter(async (context, next) =>
            {
                var services = context.HttpContext.RequestServices;
                var configuration = services.GetRequiredService<IConfiguration>();
                if (!IsAuthorized(context.HttpContext.Request, configuration))
                {
                    var logger = services.GetRequiredService<ILoggerFactory>()
                        .CreateLogger(typeof(InternalDispatchEndpoints).FullName!);
                    logger.LogWarning(
                        "Rejected unauthorized internal dispatch callback on {Path} from {RemoteIp}.",
                        context.HttpContext.Request.Path,
                        context.HttpContext.Connection.RemoteIpAddress);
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
            Money? finalPrice = notice.FinalAmount.HasValue && !string.IsNullOrWhiteSpace(notice.Currency)
                ? Money.From(notice.FinalAmount.Value, notice.Currency)
                : null;

            await notifier.NotifyRequestStatusChangedAsync(
                notice.RequestId,
                notice.Status,
                notice.ProviderId,
                finalPrice,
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
        var providedToken = request.Headers[InternalDispatchConstants.WorkerTokenHeader].ToString();
        if (string.IsNullOrEmpty(expectedToken) || string.IsNullOrEmpty(providedToken))
        {
            return false;
        }

        // Hash both tokens to fixed 32-byte digests to prevent length timing leakage.
        var expectedHash = SHA256.HashData(Encoding.UTF8.GetBytes(expectedToken));
        var providedHash = SHA256.HashData(Encoding.UTF8.GetBytes(providedToken));
        return CryptographicOperations.FixedTimeEquals(expectedHash, providedHash);
    }
}
