using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Domain.Pricing;

public static class PricingCalculator
{
    public static Money Calculate(ServiceTariff tariff, Distance distance)
    {
        ArgumentNullException.ThrowIfNull(tariff);

        decimal distanceAmount;
        try
        {
            distanceAmount = checked(distance.Kilometers * tariff.RatePerKm.Amount);
        }
        catch (OverflowException)
        {
            throw new DomainException("Calculated price exceeds the maximum supported value.");
        }

        var distanceCharge = Money.From(distanceAmount, tariff.RatePerKm.Currency);
        var subtotal = tariff.BaseFare.Add(distanceCharge);

        return subtotal.Max(tariff.MinimumFare);
    }
}
