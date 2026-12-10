using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Domain.Tests.ValueObjects;

public class LocationTests
{
    [Fact]
    public void Create_WhenCoordinatesAreValid_ShouldCreateLocation()
    {
        var location = Location.Create(-23.55052, -46.633308);

        Assert.Equal(-23.55052, location.Latitude);
        Assert.Equal(-46.633308, location.Longitude);
    }

    [Theory]
    [InlineData(-90.0001)]
    [InlineData(90.0001)]
    [InlineData(double.NaN)]
    [InlineData(double.PositiveInfinity)]
    [InlineData(double.NegativeInfinity)]
    public void Create_WhenLatitudeIsInvalid_ShouldThrowDomainException(double latitude)
    {
        Assert.Throws<DomainException>(() => Location.Create(latitude, -46.633308));
    }

    [Theory]
    [InlineData(-180.0001)]
    [InlineData(180.0001)]
    [InlineData(double.NaN)]
    [InlineData(double.PositiveInfinity)]
    [InlineData(double.NegativeInfinity)]
    public void Create_WhenLongitudeIsInvalid_ShouldThrowDomainException(double longitude)
    {
        Assert.Throws<DomainException>(() => Location.Create(-23.55052, longitude));
    }

    [Fact]
    public void DistanceTo_SameLocation_ShouldReturnZero()
    {
        var point = Location.Create(-23.55052, -46.633308);

        var distance = point.DistanceTo(point);

        Assert.Equal(Distance.Zero, distance);
    }

    [Fact]
    public void DistanceTo_KnownPointsInSaoPaulo_ShouldReturnApproximateStraightLineDistance()
    {
        // Praca da Se -> Avenida Paulista (MASP): ~2.7 km in a straight line
        var pracaDaSe = Location.Create(-23.5503099, -46.6342009);
        var masp = Location.Create(-23.561414, -46.6558819);

        var distance = pracaDaSe.DistanceTo(masp);

        Assert.InRange(distance.Kilometers, 2.4m, 2.7m);
    }

    [Theory]
    [InlineData(-90, -180)]
    [InlineData(90, 180)]
    [InlineData(0, 0)]
    public void Create_WhenBoundaryCoordinates_ShouldSucceed(double lat, double lon)
    {
        var location = Location.Create(lat, lon);

        Assert.Equal(lat, location.Latitude);
        Assert.Equal(lon, location.Longitude);
    }

    [Fact]
    public void DistanceTo_AntipodalPoints_ShouldNotThrowOverflowAndReturnHalfCircumference()
    {
        var a = Location.Create(45.0, 0.0);
        var b = Location.Create(-45.0, 180.0);

        var distance = a.DistanceTo(b);

        Assert.InRange(distance.Kilometers, 20_000m, 20_020m);
    }
}
