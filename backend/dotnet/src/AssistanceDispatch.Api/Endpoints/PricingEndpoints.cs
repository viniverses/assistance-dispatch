using AssistanceDispatch.Application.UseCases.Pricing;
using Microsoft.AspNetCore.Mvc;

namespace AssistanceDispatch.Api.Endpoints;

internal static class PricingEndpoints
{
    public static IEndpointRouteBuilder MapPricingEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/pricing").WithTags("Pricing");

        group.MapPost("/estimate", async (
            EstimatePriceQuery query,
            EstimatePriceUseCase useCase,
            CancellationToken ct) =>
        {
            var result = await useCase.ExecuteAsync(query, ct);
            return Results.Ok(result);
        })
        .WithName("EstimatePrice")
        .WithSummary("Estimate assistance service price")
        .WithDescription(
            "Calculates the estimated price based on service type tariff (base fare + distance × rate per km, respecting the minimum fare).")
        .Produces<EstimatePriceResult>(StatusCodes.Status200OK)
        .Produces<ProblemDetails>(StatusCodes.Status422UnprocessableEntity);

        return app;
    }
}
