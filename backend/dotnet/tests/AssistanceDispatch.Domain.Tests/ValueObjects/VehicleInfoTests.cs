using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Domain.Tests.ValueObjects;

public class VehicleInfoTests
{
    [Fact]
    public void Create_WhenValid_ShouldNormalizeValues()
    {
        var vehicle = VehicleInfo.Create(" abc1d23 ", " Honda Civic ", " Silver ");

        Assert.Equal("ABC1D23", vehicle.Plate);
        Assert.Equal("Honda Civic", vehicle.Model);
        Assert.Equal("Silver", vehicle.Color);
    }

    [Fact]
    public void Create_WhenColorIsWhitespace_ShouldSetColorToNull()
    {
        var vehicle = VehicleInfo.Create("ABC1D23", "Honda Civic", "   ");

        Assert.Null(vehicle.Color);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Create_WhenPlateIsMissing_ShouldThrowDomainException(string plate)
    {
        Assert.Throws<DomainException>(() => VehicleInfo.Create(plate, "Honda Civic"));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Create_WhenModelIsMissing_ShouldThrowDomainException(string model)
    {
        Assert.Throws<DomainException>(() => VehicleInfo.Create("ABC1D23", model));
    }

    [Fact]
    public void Create_WhenFieldsExceedMaxLength_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => VehicleInfo.Create(new string('A', VehicleInfo.MaxPlateLength + 1), "Civic"));
        Assert.Throws<DomainException>(() => VehicleInfo.Create("ABC1D23", new string('M', VehicleInfo.MaxModelLength + 1)));
        Assert.Throws<DomainException>(() => VehicleInfo.Create("ABC1D23", "Civic", new string('C', VehicleInfo.MaxColorLength + 1)));
    }
}
