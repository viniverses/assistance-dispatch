using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Domain.Tests.Entities;

public class ProviderTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);
    private static readonly Location SaoPaulo = Location.Create(-23.55052, -46.633308);

    private static Provider CreateTowTruckProvider() =>
        Provider.Create("Carlos Tow Services", [ServiceType.TowTruck]);

    [Fact]
    public void Create_WhenValid_ShouldStartOfflineWithNormalizedName()
    {
        var provider = Provider.Create("  Carlos Tow Services  ", [ServiceType.TowTruck, ServiceType.Flatbed]);

        Assert.NotEqual(Guid.Empty, provider.Id);
        Assert.Equal("Carlos Tow Services", provider.Name);
        Assert.False(provider.IsAvailable);
        Assert.Null(provider.ActiveRequestId);
        Assert.Equal(2, provider.SupportedServices.Count);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Create_WhenNameIsMissing_ShouldThrowDomainException(string name)
    {
        Assert.Throws<DomainException>(() => Provider.Create(name, [ServiceType.TowTruck]));
    }

    [Fact]
    public void Create_WhenNoSupportedServices_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => Provider.Create("Carlos", []));
    }

    [Fact]
    public void Create_WhenServiceTypeIsInvalid_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => Provider.Create("Carlos", [(ServiceType)999]));
    }

    [Fact]
    public void UpdateLocation_WhenOfflineAndNoActiveRequest_ShouldThrowDomainException()
    {
        var provider = CreateTowTruckProvider();

        Assert.Throws<DomainException>(() => provider.UpdateLocation(SaoPaulo, Now));
    }

    [Fact]
    public void UpdateLocation_WhenAvailable_ShouldStoreLocationAndTimestamp()
    {
        var provider = CreateTowTruckProvider();
        provider.SetAvailability(true);

        provider.UpdateLocation(SaoPaulo, Now);

        Assert.Equal(SaoPaulo, provider.LastLocation);
        Assert.Equal(Now, provider.LocationUpdatedAt);
    }

    [Fact]
    public void Create_WhenSupportedServicesIsNull_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => Provider.Create("Carlos", null!));
    }

    [Fact]
    public void Create_WhenNameOrPhoneExceedsMaxLength_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => Provider.Create(new string('A', Provider.MaxNameLength + 1), [ServiceType.TowTruck]));
        Assert.Throws<DomainException>(() => Provider.Create("Carlos", [ServiceType.TowTruck], new string('9', Provider.MaxPhoneNumberLength + 1)));
    }

    [Fact]
    public void UpdateLocation_WhenOfflineButOnActiveRequest_ShouldSucceed()
    {
        var provider = CreateTowTruckProvider();
        provider.SetAvailability(true);
        provider.AssignRequest(Guid.CreateVersion7(), ServiceType.TowTruck);
        provider.SetAvailability(false);

        provider.UpdateLocation(SaoPaulo, Now);

        Assert.Equal(SaoPaulo, provider.LastLocation);
    }

    [Fact]
    public void UpdateLocation_WhenTimestampIsOlderThanPrevious_ShouldThrowDomainException()
    {
        var provider = CreateTowTruckProvider();
        provider.SetAvailability(true);
        provider.UpdateLocation(SaoPaulo, Now);

        Assert.Throws<DomainException>(() => provider.UpdateLocation(SaoPaulo, Now.AddSeconds(-1)));
    }

    [Fact]
    public void CanReceiveOffer_WhenAllConditionsMet_ShouldReturnTrue()
    {
        var provider = CreateTowTruckProvider();
        provider.SetAvailability(true);
        provider.UpdateLocation(SaoPaulo, Now.AddMinutes(-1));

        Assert.True(provider.CanReceiveOffer(ServiceType.TowTruck, Now));
    }

    [Fact]
    public void CanReceiveOffer_WhenLocationIsStale_ShouldReturnFalse()
    {
        var provider = CreateTowTruckProvider();
        provider.SetAvailability(true);
        provider.UpdateLocation(SaoPaulo, Now.AddMinutes(-2).AddSeconds(-1));

        Assert.False(provider.CanReceiveOffer(ServiceType.TowTruck, Now));
    }

    [Fact]
    public void CanReceiveOffer_WhenLocationExactlyAtFreshnessLimit_ShouldReturnTrue()
    {
        var provider = CreateTowTruckProvider();
        provider.SetAvailability(true);
        provider.UpdateLocation(SaoPaulo, Now.AddMinutes(-2));

        Assert.True(provider.CanReceiveOffer(ServiceType.TowTruck, Now));
    }

    [Fact]
    public void CanReceiveOffer_WhenServiceTypeNotSupported_ShouldReturnFalse()
    {
        var provider = CreateTowTruckProvider();
        provider.SetAvailability(true);
        provider.UpdateLocation(SaoPaulo, Now);

        Assert.False(provider.CanReceiveOffer(ServiceType.Taxi, Now));
    }

    [Fact]
    public void CanReceiveOffer_WhenHasActiveRequest_ShouldReturnFalse()
    {
        var provider = CreateTowTruckProvider();
        provider.SetAvailability(true);
        provider.UpdateLocation(SaoPaulo, Now);
        provider.AssignRequest(Guid.CreateVersion7(), ServiceType.TowTruck);

        Assert.False(provider.CanReceiveOffer(ServiceType.TowTruck, Now));
    }

    [Fact]
    public void CanReceiveOffer_AfterReleasingRequest_ShouldReturnTrueAgain()
    {
        var provider = CreateTowTruckProvider();
        var requestId = Guid.CreateVersion7();
        provider.SetAvailability(true);
        provider.UpdateLocation(SaoPaulo, Now);
        provider.AssignRequest(requestId, ServiceType.TowTruck);

        provider.ReleaseRequest(requestId);

        Assert.True(provider.CanReceiveOffer(ServiceType.TowTruck, Now));
    }

    [Fact]
    public void ReleaseRequest_WithDifferentRequestId_ShouldKeepActiveRequest()
    {
        var provider = CreateTowTruckProvider();
        var activeRequestId = Guid.CreateVersion7();
        var otherRequestId = Guid.CreateVersion7();
        provider.SetAvailability(true);
        provider.AssignRequest(activeRequestId, ServiceType.TowTruck);

        provider.ReleaseRequest(otherRequestId);

        Assert.Equal(activeRequestId, provider.ActiveRequestId);
    }

    [Fact]
    public void AssignRequest_WhenAlreadyOnRequest_ShouldThrowDomainException()
    {
        var provider = CreateTowTruckProvider();
        provider.SetAvailability(true);
        provider.AssignRequest(Guid.CreateVersion7(), ServiceType.TowTruck);

        Assert.Throws<DomainException>(() => provider.AssignRequest(Guid.CreateVersion7(), ServiceType.TowTruck));
    }

    [Fact]
    public void AssignRequest_WhenOffline_ShouldThrowDomainException()
    {
        var provider = CreateTowTruckProvider();

        Assert.Throws<DomainException>(() => provider.AssignRequest(Guid.CreateVersion7(), ServiceType.TowTruck));
    }

    [Fact]
    public void AssignRequest_WhenServiceTypeUnsupported_ShouldThrowDomainException()
    {
        var provider = CreateTowTruckProvider();
        provider.SetAvailability(true);

        Assert.Throws<DomainException>(() => provider.AssignRequest(Guid.CreateVersion7(), ServiceType.Taxi));
    }

    [Fact]
    public void CanReceiveOffer_WhenOfflineOrNoLocationOrFutureTimestamp_ShouldReturnFalse()
    {
        var offline = CreateTowTruckProvider();
        Assert.False(offline.CanReceiveOffer(ServiceType.TowTruck, Now));

        offline.SetAvailability(true);
        Assert.False(offline.CanReceiveOffer(ServiceType.TowTruck, Now));

        offline.UpdateLocation(SaoPaulo, Now.AddSeconds(5));
        Assert.False(offline.CanReceiveOffer(ServiceType.TowTruck, Now));
    }
}
