using AssistanceDispatch.Application.Services;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Application.UseCases.Pricing;

public sealed record EstimatePriceQuery(
    ServiceType ServiceType,
    double OriginLatitude,
    double OriginLongitude,
    double? DestinationLatitude,
    double? DestinationLongitude);

public sealed record EstimatePriceResult(
    decimal DistanceKilometers,
    decimal EstimatedAmount,
    string Currency);

public sealed class EstimatePriceUseCase(PriceEstimationService priceEstimationService)
{
    public async Task<EstimatePriceResult> ExecuteAsync(EstimatePriceQuery query, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(query);

        var origin = Location.Create(query.OriginLatitude, query.OriginLongitude);
        var destination = PriceEstimationService.ParseOptionalDestination(
            query.DestinationLatitude,
            query.DestinationLongitude);

        var estimation = await priceEstimationService.EstimateAsync(query.ServiceType, origin, destination, ct);

        return new EstimatePriceResult(
            estimation.Distance.Kilometers,
            estimation.EstimatedPrice.Amount,
            estimation.EstimatedPrice.Currency);
    }
}
