using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Domain.Tests.ValueObjects;

public class DistanceTests
{
    [Fact]
    public void FromKilometers_WhenValid_ShouldCreateDistance()
    {
        var distance = Distance.FromKilometers(12.5m);

        Assert.Equal(12.5m, distance.Kilometers);
    }

    [Fact]
    public void FromKilometers_WhenNegative_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => Distance.FromKilometers(-0.001m));
    }

    [Theory]
    [InlineData(5.1234, 5.123)]
    [InlineData(5.1235, 5.124)]
    public void FromKilometers_ShouldRoundToThreeDecimalPlacesAwayFromZero(decimal input, decimal expected)
    {
        var distance = Distance.FromKilometers(input);

        Assert.Equal(expected, distance.Kilometers);
    }

    [Fact]
    public void Zero_ShouldReturnZeroKilometers()
    {
        Assert.Equal(0m, Distance.Zero.Kilometers);
    }

    [Fact]
    public void FromKilometers_WhenExceedingMaximum_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => Distance.FromKilometers(Distance.MaxKilometers + 0.001m));
    }
}
