using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Domain.Tests.ValueObjects;

public class RadiusTests
{
    [Fact]
    public void FromKilometers_WhenPositive_ShouldCreateRadiusAndConvertToMeters()
    {
        var radius = Radius.FromKilometers(5m);

        Assert.Equal(5m, radius.Kilometers);
        Assert.Equal(5000d, radius.Meters);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(-5.5)]
    public void FromKilometers_WhenZeroOrNegative_ShouldThrowDomainException(decimal kilometers)
    {
        Assert.Throws<DomainException>(() => Radius.FromKilometers(kilometers));
    }
}
