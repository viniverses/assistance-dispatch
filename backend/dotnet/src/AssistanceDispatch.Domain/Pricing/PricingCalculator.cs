using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Domain.Pricing;

public static class PricingCalculator
{
    public static Money Calculate(ServiceTariff tariff, Distance distance)
    {
        ArgumentNullException.ThrowIfNull(tariff);

        var distanceCharge = Money.From(
            distance.Kilometers * tariff.RatePerKm.Amount,
            tariff.RatePerKm.Currency);

        var subtotal = tariff.BaseFare.Add(distanceCharge);

        return subtotal.Max(tariff.MinimumFare);
    }
}
