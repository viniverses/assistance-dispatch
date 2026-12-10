using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.Pricing;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Application.Services;

public sealed record PriceEstimation(Distance Distance, Money EstimatedPrice);

public sealed class PriceEstimationService(
    IDistanceCalculator distanceCalculator,
    IServiceTariffProvider tariffProvider)
{
    public async Task<PriceEstimation> EstimateAsync(
        ServiceType serviceType,
        Location origin,
        Location? destination,
        CancellationToken ct = default)
    {
        if (!Enum.IsDefined(serviceType))
        {
            throw new DomainException("Invalid service type.");
        }

        if (serviceType == ServiceType.Taxi && destination is null)
        {
            throw new DomainException("Destination is required for taxi requests.");
        }

        var tariff = await tariffProvider.GetByServiceTypeAsync(serviceType, ct)
            ?? throw new DomainException($"No tariff configured for service type {serviceType}.");

        var distance = destination.HasValue
            ? await distanceCalculator.CalculateAsync(origin, destination.Value, ct)
            : Distance.Zero;

        var estimatedPrice = PricingCalculator.Calculate(tariff, distance);

        return new PriceEstimation(distance, estimatedPrice);
    }

    public static Location? ParseOptionalDestination(double? latitude, double? longitude)
    {
        if (latitude.HasValue != longitude.HasValue)
        {
            throw new DomainException("Both destination latitude and longitude must be provided together.");
        }

        return latitude.HasValue
            ? Location.Create(latitude.Value, longitude!.Value)
            : null;
    }
}
