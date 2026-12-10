using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Domain.Tests.ValueObjects;

public class MoneyTests
{
    [Fact]
    public void From_WhenAmountIsValid_ShouldCreateMoneyWithNormalizedCurrency()
    {
        var money = Money.From(125.5m, " brl ");

        Assert.Equal(125.50m, money.Amount);
        Assert.Equal("BRL", money.Currency);
    }

    [Fact]
    public void From_WhenAmountIsNegative_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => Money.From(-0.01m));
    }

    [Theory]
    [InlineData(10.124, 10.12)]
    [InlineData(10.125, 10.13)]
    [InlineData(10.126, 10.13)]
    public void From_ShouldRoundToTwoDecimalPlacesAwayFromZero(decimal input, decimal expected)
    {
        var money = Money.From(input);

        Assert.Equal(expected, money.Amount);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("BR")]
    [InlineData("BRLX")]
    [InlineData("123")]
    [InlineData("$$$")]
    [InlineData("A B")]
    public void From_WhenCurrencyIsInvalid_ShouldThrowDomainException(string currency)
    {
        Assert.Throws<DomainException>(() => Money.From(10m, currency));
    }

    [Fact]
    public void Zero_ShouldReturnZeroAmount()
    {
        var money = Money.Zero();

        Assert.Equal(0m, money.Amount);
        Assert.Equal("BRL", money.Currency);
    }

    [Fact]
    public void Zero_WhenCurrencyIsInvalid_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => Money.Zero("123"));
    }

    [Fact]
    public void DefaultMoney_Operations_ShouldThrowDomainException()
    {
        Money uninitialized = default;

        Assert.Throws<DomainException>(() => uninitialized.Add(default));
        Assert.Throws<DomainException>(() => uninitialized.Max(Money.From(10m)));
        Assert.Throws<DomainException>(() => Money.From(10m).Add(uninitialized));
    }

    [Fact]
    public void Add_WhenCurrenciesMatch_ShouldReturnSum()
    {
        var a = Money.From(50.25m);
        var b = Money.From(29.75m);

        var result = a.Add(b);

        Assert.Equal(Money.From(80.00m), result);
    }

    [Fact]
    public void Add_WhenCurrenciesDiffer_ShouldThrowDomainException()
    {
        var brl = Money.From(50m, "BRL");
        var usd = Money.From(10m, "USD");

        Assert.Throws<DomainException>(() => brl.Add(usd));
    }

    [Fact]
    public void Max_ShouldReturnGreaterAmount()
    {
        var calculated = Money.From(45m);
        var minimum = Money.From(60m);

        Assert.Equal(minimum, calculated.Max(minimum));
        Assert.Equal(minimum, minimum.Max(calculated));
    }

    [Fact]
    public void Max_WhenCurrenciesDiffer_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => Money.From(50m, "BRL").Max(Money.From(50m, "USD")));
    }

    [Fact]
    public void ToString_ShouldUseInvariantCulture()
    {
        var money = Money.From(125.5m, "BRL");

        Assert.Equal("BRL 125.50", money.ToString());
    }
}
