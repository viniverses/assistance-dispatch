using AssistanceDispatch.Application.Services;
using AssistanceDispatch.Application.Tests.Fakes;
using AssistanceDispatch.Application.UseCases.Pricing;
using AssistanceDispatch.Application.UseCases.Providers;
using AssistanceDispatch.Application.UseCases.Requests;
using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Application.Tests;

public class PricingAndCreateUseCaseTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task EstimatePrice_WithOriginAndDestination_CalculatesCorrectly()
    {
        var calculator = new FakeDistanceCalculator(10m);
        var tariffs = new FakeTariffProvider();
        var useCase = new EstimatePriceUseCase(new PriceEstimationService(calculator, tariffs));

        var result = await useCase.ExecuteAsync(new EstimatePriceQuery(
            ServiceType.TowTruck, -23.55, -46.63, -23.56, -46.65));

        Assert.Equal(10m, result.DistanceKilometers);
        Assert.Equal(100m, result.EstimatedAmount);
        Assert.Equal("BRL", result.Currency);
        Assert.Equal(1, calculator.CallCount);
    }

    [Fact]
    public async Task EstimatePrice_WhenPartialDestinationCoordinates_ThrowsDomainException()
    {
        var useCase = new EstimatePriceUseCase(new PriceEstimationService(new FakeDistanceCalculator(), new FakeTariffProvider()));

        await Assert.ThrowsAsync<DomainException>(() => useCase.ExecuteAsync(new EstimatePriceQuery(
            ServiceType.TowTruck, -23.55, -46.63, -23.56, null)));

        await Assert.ThrowsAsync<DomainException>(() => useCase.ExecuteAsync(new EstimatePriceQuery(
            ServiceType.TowTruck, -23.55, -46.63, null, -46.65)));
    }

    [Fact]
    public async Task EstimatePrice_WhenTaxiWithoutDestination_ThrowsDomainException()
    {
        var useCase = new EstimatePriceUseCase(new PriceEstimationService(new FakeDistanceCalculator(), new FakeTariffProvider()));

        await Assert.ThrowsAsync<DomainException>(() => useCase.ExecuteAsync(new EstimatePriceQuery(
            ServiceType.Taxi, -23.55, -46.63, null, null)));
    }

    [Fact]
    public async Task CreateAssistanceRequest_WhenValidTowTruck_ConfirmsAndPublishesEvent()
    {
        var calculator = new FakeDistanceCalculator(12m);
        var tariffs = new FakeTariffProvider();
        var repo = new InMemoryRequestRepository();
        var publisher = new FakeEventPublisher();
        var uow = new FakeUnitOfWork();
        var time = new FakeTimeProvider(Now);

        var useCase = new CreateAssistanceRequestUseCase(
            new PriceEstimationService(calculator, tariffs), repo, publisher, uow, time);

        var result = await useCase.ExecuteAsync(new CreateAssistanceRequestCommand(
            Guid.CreateVersion7(),
            ServiceType.TowTruck,
            -23.55, -46.63, -23.56, -46.65,
            "ABC1D23", "Corolla", "Silver",
            "Av. Paulista", "Marginal Tiete"));

        Assert.Equal(AssistanceRequestStatus.Searching, result.Status);
        Assert.Equal(110m, result.EstimatedAmount);
        Assert.Equal("BRL", result.Currency);
        Assert.Single(repo.Items);
        Assert.Single(publisher.Published);
        Assert.Equal(1, uow.SaveChangesCount);
    }

    [Fact]
    public async Task CreateAssistanceRequest_WhenInsuredIdEmpty_ValidatesBeforeCallingDistanceCalculator()
    {
        var calculator = new FakeDistanceCalculator();
        var useCase = new CreateAssistanceRequestUseCase(
            new PriceEstimationService(calculator, new FakeTariffProvider()),
            new InMemoryRequestRepository(),
            new FakeEventPublisher(),
            new FakeUnitOfWork(),
            new FakeTimeProvider(Now));

        await Assert.ThrowsAsync<DomainException>(() => useCase.ExecuteAsync(new CreateAssistanceRequestCommand(
            Guid.Empty, ServiceType.TowTruck, -23.55, -46.63, -23.56, -46.65, "ABC1D23", "Corolla", null)));

        Assert.Equal(0, calculator.CallCount);
    }

    [Fact]
    public async Task CreateAssistanceRequest_WhenPartialDestination_ThrowsDomainException()
    {
        var useCase = new CreateAssistanceRequestUseCase(
            new PriceEstimationService(new FakeDistanceCalculator(), new FakeTariffProvider()),
            new InMemoryRequestRepository(),
            new FakeEventPublisher(),
            new FakeUnitOfWork(),
            new FakeTimeProvider(Now));

        await Assert.ThrowsAsync<DomainException>(() => useCase.ExecuteAsync(new CreateAssistanceRequestCommand(
            Guid.CreateVersion7(), ServiceType.TowTruck, -23.55, -46.63, -23.56, null, "ABC1D23", "Corolla", null)));
    }
}

public class RequestLifecycleUseCaseTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);
    private static readonly Location Origin = Location.Create(-23.55, -46.63);
    private static readonly VehicleInfo Vehicle = VehicleInfo.Create("ABC1D23", "Corolla", "White");

    private static AssistanceRequest CreateSearchingRequest()
    {
        var req = AssistanceRequest.Create(Guid.CreateVersion7(), ServiceType.TowTruck, Origin, null, Vehicle, Money.From(100m), Now);
        req.Confirm();
        return req;
    }

    private static Provider CreateAvailableProvider(params ServiceType[] services)
    {
        var p = Provider.Create("Provider A", services.Length > 0 ? services : [ServiceType.TowTruck]);
        p.SetAvailability(true);
        p.UpdateLocation(Origin, Now);
        return p;
    }

    [Fact]
    public async Task Accept_WhenEligibleProviderAndSearchingRequest_SucceedsAndPublishesEvent()
    {
        var reqRepo = new InMemoryRequestRepository();
        var provRepo = new InMemoryProviderRepository();
        var publisher = new FakeEventPublisher();
        var uow = new FakeUnitOfWork();
        var time = new FakeTimeProvider(Now.AddSeconds(15));

        var request = CreateSearchingRequest();
        var provider = CreateAvailableProvider(ServiceType.TowTruck);
        await reqRepo.AddAsync(request);
        await provRepo.AddAsync(provider);

        var useCase = new AcceptAssistanceRequestUseCase(reqRepo, provRepo, publisher, uow, time);
        var result = await useCase.ExecuteAsync(new AcceptAssistanceRequestCommand(request.Id, provider.Id));

        Assert.True(result.Accepted);
        Assert.True(uow.LastTransaction.Committed);
        Assert.Single(publisher.Published);
        Assert.Equal(provider.Id, request.AcceptedProviderId);
        Assert.Equal(request.Id, provider.ActiveRequestId);
    }

    [Fact]
    public async Task Accept_WhenRequestNotFound_ThrowsNotFoundException()
    {
        var useCase = new AcceptAssistanceRequestUseCase(
            new InMemoryRequestRepository(),
            new InMemoryProviderRepository(),
            new FakeEventPublisher(),
            new FakeUnitOfWork(),
            new FakeTimeProvider(Now));

        await Assert.ThrowsAsync<NotFoundException>(() =>
            useCase.ExecuteAsync(new AcceptAssistanceRequestCommand(Guid.CreateVersion7(), Guid.CreateVersion7())));
    }

    [Fact]
    public async Task Accept_WhenProviderOfflineOrUnsupportedService_ThrowsDomainExceptionAndRollsBack()
    {
        var reqRepo = new InMemoryRequestRepository();
        var provRepo = new InMemoryProviderRepository();
        var uow = new FakeUnitOfWork();

        var request = CreateSearchingRequest();
        var offlineProvider = Provider.Create("Offline", [ServiceType.TowTruck]);
        var taxiProvider = CreateAvailableProvider(ServiceType.Taxi);

        await reqRepo.AddAsync(request);
        await provRepo.AddAsync(offlineProvider);
        await provRepo.AddAsync(taxiProvider);

        var useCase = new AcceptAssistanceRequestUseCase(reqRepo, provRepo, new FakeEventPublisher(), uow, new FakeTimeProvider(Now));

        await Assert.ThrowsAsync<DomainException>(() =>
            useCase.ExecuteAsync(new AcceptAssistanceRequestCommand(request.Id, offlineProvider.Id)));
        Assert.True(uow.LastTransaction.RolledBack);
        Assert.Equal(CancellationToken.None, uow.LastTransaction.RollbackToken);

        // Reset request back to searching to test unsupported service on in-memory fake
        var request2 = CreateSearchingRequest();
        await reqRepo.AddAsync(request2);

        await Assert.ThrowsAsync<DomainException>(() =>
            useCase.ExecuteAsync(new AcceptAssistanceRequestCommand(request2.Id, taxiProvider.Id)));
    }

    [Fact]
    public async Task Accept_WhenProviderAlreadyBusy_ThrowsConflictException()
    {
        var reqRepo = new InMemoryRequestRepository();
        var provRepo = new InMemoryProviderRepository();
        var request = CreateSearchingRequest();
        var provider = CreateAvailableProvider(ServiceType.TowTruck);
        provider.AssignRequest(Guid.CreateVersion7(), ServiceType.TowTruck);

        await reqRepo.AddAsync(request);
        await provRepo.AddAsync(provider);

        var useCase = new AcceptAssistanceRequestUseCase(reqRepo, provRepo, new FakeEventPublisher(), new FakeUnitOfWork(), new FakeTimeProvider(Now));

        await Assert.ThrowsAsync<ConflictException>(() =>
            useCase.ExecuteAsync(new AcceptAssistanceRequestCommand(request.Id, provider.Id)));
    }

    [Fact]
    public async Task DeclineOffer_WhenValid_PublishesEventAndRejectsUnknownProvider()
    {
        var reqRepo = new InMemoryRequestRepository();
        var provRepo = new InMemoryProviderRepository();
        var publisher = new FakeEventPublisher();
        var uow = new FakeUnitOfWork();
        var request = CreateSearchingRequest();
        var provider = CreateAvailableProvider();

        await reqRepo.AddAsync(request);
        await provRepo.AddAsync(provider);

        var useCase = new DeclineOfferUseCase(reqRepo, provRepo, publisher, uow, new FakeTimeProvider(Now));

        await Assert.ThrowsAsync<NotFoundException>(() =>
            useCase.ExecuteAsync(new DeclineOfferCommand(request.Id, Guid.CreateVersion7())));

        await useCase.ExecuteAsync(new DeclineOfferCommand(request.Id, provider.Id));
        Assert.Single(publisher.Published);
        Assert.Equal(1, uow.SaveChangesCount);
    }

    [Fact]
    public async Task StartAndCompleteService_HappyPath_TransitionsAndReleasesOnlyMatchingRequest()
    {
        var reqRepo = new InMemoryRequestRepository();
        var provRepo = new InMemoryProviderRepository();
        var tariffs = new FakeTariffProvider();
        var publisher = new FakeEventPublisher();
        var uow = new FakeUnitOfWork();
        var time = new FakeTimeProvider(Now);

        var request = CreateSearchingRequest();
        var provider = CreateAvailableProvider();
        request.Accept(provider.Id, Now.AddSeconds(10));
        provider.AssignRequest(request.Id, ServiceType.TowTruck);

        await reqRepo.AddAsync(request);
        await provRepo.AddAsync(provider);

        time.CurrentUtcNow = Now.AddMinutes(5);
        var startUseCase = new StartServiceUseCase(reqRepo, publisher, uow, time);
        await startUseCase.ExecuteAsync(new StartServiceCommand(request.Id, provider.Id));
        Assert.Equal(AssistanceRequestStatus.InProgress, request.Status);

        time.CurrentUtcNow = Now.AddMinutes(20);
        var completeUseCase = new CompleteServiceUseCase(reqRepo, provRepo, tariffs, publisher, uow, time);
        var completed = await completeUseCase.ExecuteAsync(new CompleteServiceCommand(request.Id, provider.Id, 15m));

        Assert.Equal(125m, completed.FinalAmount);
        Assert.Equal(AssistanceRequestStatus.Completed, request.Status);
        Assert.Null(provider.ActiveRequestId);
        Assert.Equal(2, publisher.Published.Count);
    }

    [Fact]
    public async Task CompleteService_WhenWrongProvider_ThrowsForbiddenBeforeFetchingTariff()
    {
        var reqRepo = new InMemoryRequestRepository();
        var tariffs = new FakeTariffProvider();
        var request = CreateSearchingRequest();
        var assigned = Guid.CreateVersion7();
        request.Accept(assigned, Now.AddSeconds(10));
        request.StartService(assigned, Now.AddMinutes(1));
        await reqRepo.AddAsync(request);

        var useCase = new CompleteServiceUseCase(
            reqRepo, new InMemoryProviderRepository(), tariffs, new FakeEventPublisher(), new FakeUnitOfWork(), new FakeTimeProvider(Now.AddMinutes(10)));

        await Assert.ThrowsAsync<ForbiddenException>(() =>
            useCase.ExecuteAsync(new CompleteServiceCommand(request.Id, Guid.CreateVersion7(), 10m)));

        Assert.Equal(0, tariffs.CallCount);
    }

    [Fact]
    public async Task CancelAndReopenSearch_ReleaseAssignedProviderAndPublishEvents()
    {
        var reqRepo = new InMemoryRequestRepository();
        var provRepo = new InMemoryProviderRepository();
        var publisher = new FakeEventPublisher();
        var uow = new FakeUnitOfWork();
        var time = new FakeTimeProvider(Now.AddMinutes(2));

        var request = CreateSearchingRequest();
        var provider = CreateAvailableProvider();
        request.Accept(provider.Id, Now.AddMinutes(1));
        provider.AssignRequest(request.Id, ServiceType.TowTruck);
        await reqRepo.AddAsync(request);
        await provRepo.AddAsync(provider);

        var reopen = new ReopenSearchUseCase(reqRepo, provRepo, publisher, uow, time);
        await reopen.ExecuteAsync(new ReopenSearchCommand(request.Id));

        Assert.Equal(AssistanceRequestStatus.Searching, request.Status);
        Assert.Null(provider.ActiveRequestId);
        Assert.Single(publisher.Published);

        var cancel = new CancelAssistanceRequestUseCase(reqRepo, provRepo, publisher, uow, time);
        await cancel.ExecuteAsync(new CancelAssistanceRequestCommand(request.Id, "User cancelled"));

        Assert.Equal(AssistanceRequestStatus.Cancelled, request.Status);
        Assert.Equal("User cancelled", request.CancellationReason);
        Assert.Equal(2, publisher.Published.Count);
    }
}

public class ProviderUseCaseTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task RegisterUpdateAvailabilityAndLocation_HappyPath()
    {
        var repo = new InMemoryProviderRepository();
        var uow = new FakeUnitOfWork();
        var time = new FakeTimeProvider(Now);

        var register = new RegisterProviderUseCase(repo, uow);
        var created = await register.ExecuteAsync(new RegisterProviderCommand("Carlos", [ServiceType.TowTruck], "+55 11 99999-0000"));
        Assert.False(created.IsAvailable);

        var availability = new UpdateProviderAvailabilityUseCase(repo, uow);
        await availability.ExecuteAsync(new UpdateProviderAvailabilityCommand(created.ProviderId, true));
        Assert.True(repo.Items[created.ProviderId].IsAvailable);

        var location = new UpdateProviderLocationUseCase(repo, uow, time);
        await location.ExecuteAsync(new UpdateProviderLocationCommand(created.ProviderId, -23.55, -46.63));
        Assert.Equal(Now, repo.Items[created.ProviderId].LocationUpdatedAt);
    }

    [Fact]
    public async Task UpdateAvailabilityAndLocation_WhenProviderNotFound_ThrowsNotFoundException()
    {
        var repo = new InMemoryProviderRepository();
        var uow = new FakeUnitOfWork();

        await Assert.ThrowsAsync<NotFoundException>(() =>
            new UpdateProviderAvailabilityUseCase(repo, uow)
                .ExecuteAsync(new UpdateProviderAvailabilityCommand(Guid.CreateVersion7(), true)));

        await Assert.ThrowsAsync<NotFoundException>(() =>
            new UpdateProviderLocationUseCase(repo, uow, new FakeTimeProvider(Now))
                .ExecuteAsync(new UpdateProviderLocationCommand(Guid.CreateVersion7(), -23.55, -46.63)));
    }

    [Fact]
    public async Task HaversineDistanceCalculator_WhenCancelled_ThrowsOperationCanceledException()
    {
        var calculator = new HaversineDistanceCalculator();
        using var cts = new CancellationTokenSource();
        cts.Cancel();

        await Assert.ThrowsAsync<OperationCanceledException>(() =>
            calculator.CalculateAsync(Location.Create(0, 0), Location.Create(1, 1), cts.Token));
    }
}
