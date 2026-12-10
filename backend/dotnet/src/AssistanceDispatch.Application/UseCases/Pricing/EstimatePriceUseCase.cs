using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.Pricing;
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

public sealed class EstimatePriceUseCase(
    IDistanceCalculator distanceCalculator,
    IServiceTariffProvider tariffProvider)
{
    public async Task<EstimatePriceResult> ExecuteAsync(EstimatePriceQuery query, CancellationToken ct = default)
    {
        var tariff = await tariffProvider.GetByServiceTypeAsync(query.ServiceType, ct)
            ?? throw new DomainException($"No tariff configured for service type {query.ServiceType}.");

        var origin = Location.Create(query.OriginLatitude, query.OriginLongitude);

        Distance distance;
        if (query.DestinationLatitude.HasValue && query.DestinationLongitude.HasValue)
        {
            var destination = Location.Create(query.DestinationLatitude.Value, query.DestinationLongitude.Value);
            distance = await distanceCalculator.CalculateAsync(origin, destination, ct);
        }
        else
        {
            distance = Distance.Zero;
        }

        var estimatedPrice = PricingCalculator.Calculate(tariff, distance);

        return new EstimatePriceResult(
            distance.Kilometers,
            estimatedPrice.Amount,
            estimatedPrice.Currency);
    }
}
