using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Pricing;
using AssistanceDispatch.Domain.ValueObjects;
using Microsoft.Extensions.Options;

namespace AssistanceDispatch.Infrastructure.Pricing;

public sealed class TariffOptions
{
    public const string SectionName = "Tariffs";

    public string Currency { get; set; } = "BRL";
    public Dictionary<string, ServiceTariffItem> Services { get; set; } = new(StringComparer.OrdinalIgnoreCase);
}

public sealed class ServiceTariffItem
{
    public decimal BaseFare { get; set; }
    public decimal RatePerKm { get; set; }
    public decimal MinimumFare { get; set; }
    public string? Currency { get; set; }
}

internal sealed class DefaultServiceTariffProvider : IServiceTariffProvider
{
    private readonly IReadOnlyDictionary<ServiceType, ServiceTariff> _tariffs;

    public DefaultServiceTariffProvider(IOptions<TariffOptions>? optionsAccessor = null)
    {
        var defaults = new Dictionary<ServiceType, ServiceTariff>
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

        var options = optionsAccessor?.Value;
        if (options is not null && options.Services.Count > 0)
        {
            foreach (var (key, item) in options.Services)
            {
                if (Enum.TryParse<ServiceType>(key, ignoreCase: true, out var serviceType))
                {
                    var currency = string.IsNullOrWhiteSpace(item.Currency) ? options.Currency : item.Currency;
                    defaults[serviceType] = ServiceTariff.Create(
                        serviceType,
                        Money.From(item.BaseFare, currency),
                        Money.From(item.RatePerKm, currency),
                        Money.From(item.MinimumFare, currency));
                }
            }
        }

        _tariffs = defaults;
    }

    public Task<ServiceTariff?> GetByServiceTypeAsync(ServiceType serviceType, CancellationToken ct = default)
    {
        _tariffs.TryGetValue(serviceType, out var tariff);
        return Task.FromResult(tariff);
    }
}
