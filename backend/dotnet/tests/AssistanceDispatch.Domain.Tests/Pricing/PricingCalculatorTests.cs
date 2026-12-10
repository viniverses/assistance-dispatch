using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.Pricing;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Domain.Tests.Pricing;

public class PricingCalculatorTests
{
    private static ServiceTariff DefaultTowTruckTariff() =>
        ServiceTariff.Create(
            ServiceType.TowTruck,
            baseFare: Money.From(50m),
            ratePerKm: Money.From(5m),
            minimumFare: Money.From(80m));

    [Fact]
    public void Calculate_WhenSubtotalExceedsMinimum_ShouldReturnBaseFarePlusDistanceCharge()
    {
        var tariff = DefaultTowTruckTariff();
        var distance = Distance.FromKilometers(10m);

        var price = PricingCalculator.Calculate(tariff, distance);

        Assert.Equal(Money.From(100.00m), price);
    }

    [Fact]
    public void Calculate_WhenSubtotalIsBelowMinimum_ShouldReturnMinimumFare()
    {
        var tariff = DefaultTowTruckTariff();
        var distance = Distance.FromKilometers(2m); // 50 + (2 * 5) = 60 < 80

        var price = PricingCalculator.Calculate(tariff, distance);

        Assert.Equal(Money.From(80.00m), price);
    }

    [Fact]
    public void Calculate_WhenDistanceIsZero_ShouldRespectMinimumFare()
    {
        var tariff = DefaultTowTruckTariff();

        var price = PricingCalculator.Calculate(tariff, Distance.Zero);

        Assert.Equal(Money.From(80.00m), price);
    }

    [Fact]
    public void Calculate_ShouldRoundToTwoDecimalPlaces()
    {
        var tariff = ServiceTariff.Create(
            ServiceType.TowTruck,
            baseFare: Money.From(40m),
            ratePerKm: Money.From(4.55m),
            minimumFare: Money.From(50m));
        var distance = Distance.FromKilometers(3.333m); // 40 + (3.333 * 4.55 = 15.16515) -> 55.17

        var price = PricingCalculator.Calculate(tariff, distance);

        Assert.Equal(Money.From(55.17m), price);
    }

    [Fact]
    public void ServiceTariff_WhenCurrenciesDiffer_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => ServiceTariff.Create(
            ServiceType.TowTruck,
            baseFare: Money.From(50m, "BRL"),
            ratePerKm: Money.From(5m, "USD"),
            minimumFare: Money.From(80m, "BRL")));
    }

    [Fact]
    public void ServiceTariff_WhenServiceTypeIsInvalid_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => ServiceTariff.Create(
            (ServiceType)999,
            baseFare: Money.From(50m),
            ratePerKm: Money.From(5m),
            minimumFare: Money.From(80m)));
    }

    [Fact]
    public void ServiceTariff_WhenMinimumFareCurrencyDiffers_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => ServiceTariff.Create(
            ServiceType.TowTruck,
            baseFare: Money.From(50m, "BRL"),
            ratePerKm: Money.From(5m, "BRL"),
            minimumFare: Money.From(80m, "USD")));
    }

    [Fact]
    public void ServiceTariff_WhenMoneyIsUninitialized_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => ServiceTariff.Create(
            ServiceType.TowTruck,
            baseFare: default,
            ratePerKm: default,
            minimumFare: default));
    }

    [Fact]
    public void Calculate_WhenTariffIsNull_ShouldThrowArgumentNullException()
    {
        Assert.Throws<ArgumentNullException>(() => PricingCalculator.Calculate(null!, Distance.Zero));
    }

    [Fact]
    public void Calculate_WhenSubtotalEqualsMinimumFare_ShouldReturnExactAmount()
    {
        var tariff = DefaultTowTruckTariff(); // 50 + 6*5 = 80 == 80
        var price = PricingCalculator.Calculate(tariff, Distance.FromKilometers(6m));

        Assert.Equal(Money.From(80m), price);
    }
}
