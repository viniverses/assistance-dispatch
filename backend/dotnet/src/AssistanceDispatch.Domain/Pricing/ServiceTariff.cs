using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Domain.Pricing;

public sealed record ServiceTariff
{
    public ServiceType ServiceType { get; }
    public Money BaseFare { get; }
    public Money RatePerKm { get; }
    public Money MinimumFare { get; }

    private ServiceTariff(
        ServiceType serviceType,
        Money baseFare,
        Money ratePerKm,
        Money minimumFare)
    {
        ServiceType = serviceType;
        BaseFare = baseFare;
        RatePerKm = ratePerKm;
        MinimumFare = minimumFare;
    }

    public static ServiceTariff Create(
        ServiceType serviceType,
        Money baseFare,
        Money ratePerKm,
        Money minimumFare)
    {
        if (!Enum.IsDefined(serviceType))
        {
            throw new DomainException("Invalid service type.");
        }

        if (!baseFare.IsInitialized || !ratePerKm.IsInitialized || !minimumFare.IsInitialized)
        {
            throw new DomainException("All tariff amounts must have a valid 3-letter ISO currency code.");
        }

        if (baseFare.Currency != ratePerKm.Currency || baseFare.Currency != minimumFare.Currency)
        {
            throw new DomainException("All tariff amounts must use the same currency.");
        }

        return new ServiceTariff(serviceType, baseFare, ratePerKm, minimumFare);
    }
}
