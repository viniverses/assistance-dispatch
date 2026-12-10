using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Pricing;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Infrastructure.Pricing;

internal sealed class DefaultServiceTariffProvider : IServiceTariffProvider
{
    private static readonly IReadOnlyDictionary<ServiceType, ServiceTariff> Tariffs =
        new Dictionary<ServiceType, ServiceTariff>
        {
            [ServiceType.TowTruck] = ServiceTariff.Create(
                ServiceType.TowTruck,
                baseFare: Money.From(60m),
                ratePerKm: Money.From(6.50m),
                minimumFare: Money.From(95m)),

            [ServiceType.Flatbed] = ServiceTariff.Create(
                ServiceType.Flatbed,
                baseFare: Money.From(80m),
                ratePerKm: Money.From(8.00m),
                minimumFare: Money.From(120m)),

            [ServiceType.Taxi] = ServiceTariff.Create(
                ServiceType.Taxi,
                baseFare: Money.From(10m),
                ratePerKm: Money.From(3.50m),
                minimumFare: Money.From(20m))
        };

    public Task<ServiceTariff?> GetByServiceTypeAsync(ServiceType serviceType, CancellationToken ct = default)
    {
        Tariffs.TryGetValue(serviceType, out var tariff);
        return Task.FromResult(tariff);
    }
}
