using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Domain.Tests.Entities;

public class AssistanceRequestTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);
    private static readonly Location Origin = Location.Create(-23.55052, -46.633308);
    private static readonly Location Destination = Location.Create(-23.561414, -46.6558819);
    private static readonly VehicleInfo Vehicle = VehicleInfo.Create("ABC1D23", "Toyota Corolla", "White");
    private static readonly Money EstimatedPrice = Money.From(120m);

    private static AssistanceRequest CreateTowTruckRequest() =>
        AssistanceRequest.Create(
            insuredId: Guid.CreateVersion7(),
            serviceType: ServiceType.TowTruck,
            origin: Origin,
            destination: Destination,
            vehicle: Vehicle,
            estimatedPrice: EstimatedPrice,
            createdAt: Now);

    [Fact]
    public void Create_WhenTowTruckIsValid_ShouldStartInCreatedStatus()
    {
        var request = CreateTowTruckRequest();

        Assert.NotEqual(Guid.Empty, request.Id);
        Assert.Equal(AssistanceRequestStatus.Created, request.Status);
        Assert.Equal(ServiceType.TowTruck, request.ServiceType);
        Assert.Equal(EstimatedPrice, request.EstimatedPrice);
        Assert.Null(request.AcceptedProviderId);
    }

    [Fact]
    public void Create_WhenInsuredIdIsEmpty_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => AssistanceRequest.Create(
            Guid.Empty, ServiceType.TowTruck, Origin, Destination, Vehicle, EstimatedPrice, Now));
    }

    [Fact]
    public void Create_WhenTaxiWithoutDestination_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => AssistanceRequest.Create(
            Guid.CreateVersion7(), ServiceType.Taxi, Origin, destination: null, vehicle: null, EstimatedPrice, Now));
    }

    [Fact]
    public void Create_WhenTaxiWithDestinationAndNoVehicle_ShouldSucceed()
    {
        var request = AssistanceRequest.Create(
            Guid.CreateVersion7(), ServiceType.Taxi, Origin, Destination, vehicle: null, EstimatedPrice, Now);

        Assert.Equal(ServiceType.Taxi, request.ServiceType);
        Assert.Null(request.Vehicle);
    }

    [Theory]
    [InlineData(ServiceType.TowTruck)]
    [InlineData(ServiceType.Flatbed)]
    public void Create_WhenTowTruckOrFlatbedWithoutVehicle_ShouldThrowDomainException(ServiceType serviceType)
    {
        Assert.Throws<DomainException>(() => AssistanceRequest.Create(
            Guid.CreateVersion7(), serviceType, Origin, Destination, vehicle: null, EstimatedPrice, Now));
    }

    [Fact]
    public void FullHappyPath_CreatedToCompleted_ShouldTransitionCorrectly()
    {
        var request = CreateTowTruckRequest();
        var providerId = Guid.CreateVersion7();
        var finalPrice = Money.From(135.50m);

        request.Confirm();
        Assert.Equal(AssistanceRequestStatus.Searching, request.Status);

        request.Accept(providerId, Now.AddSeconds(20));
        Assert.Equal(AssistanceRequestStatus.Accepted, request.Status);
        Assert.Equal(providerId, request.AcceptedProviderId);
        Assert.Equal(Now.AddSeconds(20), request.AcceptedAt);

        request.StartService(providerId, Now.AddMinutes(15));
        Assert.Equal(AssistanceRequestStatus.InProgress, request.Status);
        Assert.Equal(Now.AddMinutes(15), request.StartedAt);

        request.Complete(providerId, finalPrice, Now.AddMinutes(45));
        Assert.Equal(AssistanceRequestStatus.Completed, request.Status);
        Assert.Equal(finalPrice, request.FinalPrice);
        Assert.Equal(Now.AddMinutes(45), request.CompletedAt);
    }

    [Fact]
    public void Accept_WhenAlreadyAccepted_ShouldThrowDomainException()
    {
        var request = CreateTowTruckRequest();
        request.Confirm();
        request.Accept(Guid.CreateVersion7(), Now.AddSeconds(10));

        Assert.Throws<DomainException>(() => request.Accept(Guid.CreateVersion7(), Now.AddSeconds(11)));
    }

    [Fact]
    public void Accept_WhenStillCreated_ShouldThrowDomainException()
    {
        var request = CreateTowTruckRequest();

        Assert.Throws<DomainException>(() => request.Accept(Guid.CreateVersion7(), Now));
    }

    [Fact]
    public void StartService_WhenCalledByDifferentProvider_ShouldThrowDomainException()
    {
        var request = CreateTowTruckRequest();
        request.Confirm();
        request.Accept(Guid.CreateVersion7(), Now);

        Assert.Throws<ForbiddenException>(() => request.StartService(Guid.CreateVersion7(), Now.AddMinutes(10)));
    }

    [Fact]
    public void Complete_WhenCalledByDifferentProvider_ShouldThrowDomainException()
    {
        var request = CreateTowTruckRequest();
        var assignedProvider = Guid.CreateVersion7();
        request.Confirm();
        request.Accept(assignedProvider, Now);
        request.StartService(assignedProvider, Now.AddMinutes(10));

        Assert.Throws<ForbiddenException>(() => request.Complete(Guid.CreateVersion7(), Money.From(150m), Now.AddMinutes(30)));
    }

    [Fact]
    public void MarkNoProviderFound_ThenReopenSearch_ShouldReturnToSearching()
    {
        var request = CreateTowTruckRequest();
        request.Confirm();

        request.MarkNoProviderFound();
        Assert.Equal(AssistanceRequestStatus.NoProviderFound, request.Status);

        request.ReopenSearch();
        Assert.Equal(AssistanceRequestStatus.Searching, request.Status);
    }

    [Fact]
    public void ReopenSearch_FromAccepted_ShouldClearProviderAndReturnToSearching()
    {
        var request = CreateTowTruckRequest();
        request.Confirm();
        request.Accept(Guid.CreateVersion7(), Now);

        request.ReopenSearch();

        Assert.Equal(AssistanceRequestStatus.Searching, request.Status);
        Assert.Null(request.AcceptedProviderId);
        Assert.Null(request.AcceptedAt);
    }

    [Fact]
    public void Cancel_FromSearching_ShouldTransitionToCancelled()
    {
        var request = CreateTowTruckRequest();
        request.Confirm();

        request.Cancel(Now.AddMinutes(1), "  Insured changed mind  ");

        Assert.Equal(AssistanceRequestStatus.Cancelled, request.Status);
        Assert.Equal(Now.AddMinutes(1), request.CancelledAt);
        Assert.Equal("Insured changed mind", request.CancellationReason);
    }

    [Fact]
    public void Cancel_FromAccepted_ShouldTransitionToCancelled()
    {
        var request = CreateTowTruckRequest();
        request.Confirm();
        request.Accept(Guid.CreateVersion7(), Now);

        request.Cancel(Now.AddMinutes(5));

        Assert.Equal(AssistanceRequestStatus.Cancelled, request.Status);
        Assert.Null(request.CancellationReason);
    }

    [Fact]
    public void Cancel_FromInProgress_ShouldThrowDomainException()
    {
        var request = CreateTowTruckRequest();
        var providerId = Guid.CreateVersion7();
        request.Confirm();
        request.Accept(providerId, Now);
        request.StartService(providerId, Now.AddMinutes(10));

        Assert.Throws<DomainException>(() => request.Cancel(Now.AddMinutes(12)));
    }

    [Fact]
    public void Confirm_WhenAlreadySearching_ShouldThrowDomainException()
    {
        var request = CreateTowTruckRequest();
        request.Confirm();

        Assert.Throws<DomainException>(() => request.Confirm());
    }

    [Fact]
    public void Cancel_FromNoProviderFound_ShouldTransitionToCancelled()
    {
        var request = CreateTowTruckRequest();
        request.Confirm();
        request.MarkNoProviderFound();

        request.Cancel(Now.AddMinutes(5), "Operator cancelled");

        Assert.Equal(AssistanceRequestStatus.Cancelled, request.Status);
        Assert.Equal("Operator cancelled", request.CancellationReason);
    }

    [Fact]
    public void Create_WhenEstimatedPriceUninitializedOrAddressesTooLong_ShouldThrowDomainException()
    {
        Assert.Throws<DomainException>(() => AssistanceRequest.Create(
            Guid.CreateVersion7(), ServiceType.TowTruck, Origin, Destination, Vehicle, default, Now));

        Assert.Throws<DomainException>(() => AssistanceRequest.Create(
            Guid.CreateVersion7(), ServiceType.TowTruck, Origin, Destination, Vehicle, EstimatedPrice, Now,
            originAddress: new string('X', AssistanceRequest.MaxAddressLength + 1)));

        Assert.Throws<DomainException>(() => AssistanceRequest.Create(
            Guid.CreateVersion7(), ServiceType.TowTruck, Origin, Destination, Vehicle, EstimatedPrice, Now,
            destinationAddress: new string('Y', AssistanceRequest.MaxAddressLength + 1)));
    }

    [Fact]
    public void Create_WhenDestinationIsNull_ShouldIgnoreDestinationAddress()
    {
        var request = AssistanceRequest.Create(
            Guid.CreateVersion7(), ServiceType.TowTruck, Origin, destination: null, Vehicle, EstimatedPrice, Now,
            originAddress: "  Av. Paulista  ",
            destinationAddress: "Should be ignored");

        Assert.Equal("Av. Paulista", request.OriginAddress);
        Assert.Null(request.DestinationAddress);
    }

    [Fact]
    public void Complete_WhenFinalPriceCurrencyDiffers_ShouldThrowDomainException()
    {
        var request = CreateTowTruckRequest();
        var providerId = Guid.CreateVersion7();
        request.Confirm();
        request.Accept(providerId, Now.AddMinutes(1));
        request.StartService(providerId, Now.AddMinutes(5));

        Assert.Throws<DomainException>(() => request.Complete(providerId, Money.From(150m, "USD"), Now.AddMinutes(20)));
    }

    [Fact]
    public void Lifecycle_WhenTimestampsGoBackwards_ShouldThrowDomainException()
    {
        var request = CreateTowTruckRequest();
        var providerId = Guid.CreateVersion7();
        request.Confirm();

        Assert.Throws<DomainException>(() => request.Accept(providerId, Now.AddSeconds(-1)));
        Assert.Throws<DomainException>(() => request.Cancel(Now.AddSeconds(-1)));

        request.Accept(providerId, Now.AddMinutes(5));
        Assert.Throws<DomainException>(() => request.StartService(providerId, Now.AddMinutes(4)));

        request.StartService(providerId, Now.AddMinutes(10));
        Assert.Throws<DomainException>(() => request.Complete(providerId, Money.From(150m), Now.AddMinutes(9)));
    }

    [Fact]
    public void Cancel_WhenReasonTooLong_ShouldThrowDomainException()
    {
        var request = CreateTowTruckRequest();
        request.Confirm();

        Assert.Throws<DomainException>(() => request.Cancel(
            Now.AddMinutes(1),
            new string('R', AssistanceRequest.MaxCancellationReasonLength + 1)));
    }

    [Fact]
    public void EnsureCanDeclineOffer_OnlyAllowedWhileSearching()
    {
        var request = CreateTowTruckRequest();
        Assert.Throws<DomainException>(() => request.EnsureCanDeclineOffer());

        request.Confirm();
        request.EnsureCanDeclineOffer();

        request.Accept(Guid.CreateVersion7(), Now.AddMinutes(1));
        Assert.Throws<DomainException>(() => request.EnsureCanDeclineOffer());
    }

    [Fact]
    public void Accept_WithEstimatedArrivalMinutes_ShouldComputeEstimatedArrivalAt_AndResetOnReopen()
    {
        var request = CreateTowTruckRequest();
        var providerId = Guid.CreateVersion7();
        var acceptedAt = Now.AddMinutes(2);
        request.Confirm();

        request.Accept(providerId, acceptedAt, estimatedArrivalMinutes: 12);

        Assert.Equal(12, request.EstimatedArrivalMinutes);
        Assert.Equal(acceptedAt.AddMinutes(12), request.EstimatedArrivalAt);

        request.ReopenSearch();

        Assert.Null(request.EstimatedArrivalMinutes);
        Assert.Null(request.EstimatedArrivalAt);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    [InlineData(181)]
    public void Accept_WithOutOfRangeEstimatedArrivalMinutes_ShouldThrowDomainException(int minutes)
    {
        var request = CreateTowTruckRequest();
        request.Confirm();

        Assert.Throws<DomainException>(() =>
            request.Accept(Guid.CreateVersion7(), Now.AddMinutes(1), minutes));
    }
}
