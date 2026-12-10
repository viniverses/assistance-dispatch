using AssistanceDispatch.Application.UseCases.Requests;
using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;
using AssistanceDispatch.Infrastructure.Persistence;
using AssistanceDispatch.Infrastructure.Persistence.Repositories;
using AssistanceDispatch.Integration.Tests.Fixtures;
using Microsoft.EntityFrameworkCore;

namespace AssistanceDispatch.Integration.Tests;

[Collection(PostgresCollection.Name)]
public class ConcurrentAcceptTests(PostgresContainerFixture fixture)
{
    private static readonly Location Origin = Location.Create(-23.55052, -46.633308);
    private static readonly VehicleInfo Vehicle = VehicleInfo.Create("ABC1D23", "Toyota Corolla", "White");

    [Fact]
    public async Task Accept_WhenMultipleProvidersCompeteConcurrently_ShouldAllowOnlyOneWinner()
    {
        await fixture.ResetDatabaseAsync();
        var now = DateTimeOffset.UtcNow;
        var request = AssistanceRequest.Create(
            Guid.CreateVersion7(),
            ServiceType.TowTruck,
            Origin,
            destination: null,
            Vehicle,
            Money.From(100m),
            now);
        request.Confirm();

        var providers = Enumerable.Range(1, 5)
            .Select(i =>
            {
                var p = Provider.Create($"Provider {i}", [ServiceType.TowTruck]);
                p.SetAvailability(true);
                p.UpdateLocation(Origin, now);
                return p;
            })
            .ToList();

        await using (var setupDb = fixture.CreateDbContext())
        {
            setupDb.AssistanceRequests.Add(request);
            setupDb.Providers.AddRange(providers);
            await setupDb.SaveChangesAsync();
        }

        var startGate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        var tasks = providers.Select(async provider =>
        {
            await startGate.Task;
            await using var db = fixture.CreateDbContext();
            var useCase = new AcceptAssistanceRequestUseCase(
                new AssistanceRequestRepository(db),
                new ProviderRepository(db),
                new EfCoreUnitOfWork(db, new NoOpEventPublisher()),
                TimeProvider.System);

            return (provider.Id, Result: await useCase.ExecuteAsync(new AcceptAssistanceRequestCommand(request.Id, provider.Id)));
        }).ToArray();

        startGate.SetResult();
        var outcomes = await Task.WhenAll(tasks);

        var winners = outcomes.Where(o => o.Result.Accepted).ToList();
        var losers = outcomes.Where(o => !o.Result.Accepted).ToList();

        Assert.Single(winners);
        Assert.Equal(4, losers.Count);

        await using var verifyDb = fixture.CreateDbContext();
        var savedRequest = await verifyDb.AssistanceRequests.AsNoTracking().SingleAsync(r => r.Id == request.Id);
        Assert.Equal(AssistanceRequestStatus.Accepted, savedRequest.Status);
        Assert.Equal(winners[0].Id, savedRequest.AcceptedProviderId);

        var assignedProviders = await verifyDb.Providers
            .AsNoTracking()
            .Where(p => p.ActiveRequestId == request.Id)
            .ToListAsync();

        Assert.Single(assignedProviders);
        Assert.Equal(winners[0].Id, assignedProviders[0].Id);
    }

    [Fact]
    public async Task Accept_WhenSameProviderCompetesForTwoRequestsConcurrently_ShouldAcceptOnlyOne()
    {
        await fixture.ResetDatabaseAsync();
        var now = DateTimeOffset.UtcNow;
        var requestA = AssistanceRequest.Create(Guid.CreateVersion7(), ServiceType.TowTruck, Origin, null, Vehicle, Money.From(100m), now);
        requestA.Confirm();
        var requestB = AssistanceRequest.Create(Guid.CreateVersion7(), ServiceType.TowTruck, Origin, null, Vehicle, Money.From(100m), now);
        requestB.Confirm();

        var provider = Provider.Create("Solo Provider", [ServiceType.TowTruck]);
        provider.SetAvailability(true);
        provider.UpdateLocation(Origin, now);

        await using (var setupDb = fixture.CreateDbContext())
        {
            setupDb.AssistanceRequests.AddRange(requestA, requestB);
            setupDb.Providers.Add(provider);
            await setupDb.SaveChangesAsync();
        }

        var startGate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var requestIds = new[] { requestA.Id, requestB.Id };
        var tasks = requestIds.Select(async requestId =>
        {
            await startGate.Task;
            await using var db = fixture.CreateDbContext();
            var useCase = new AcceptAssistanceRequestUseCase(
                new AssistanceRequestRepository(db),
                new ProviderRepository(db),
                new EfCoreUnitOfWork(db, new NoOpEventPublisher()),
                TimeProvider.System);

            try
            {
                var result = await useCase.ExecuteAsync(new AcceptAssistanceRequestCommand(requestId, provider.Id));
                return result.Accepted;
            }
            catch (ConflictException)
            {
                return false;
            }
        }).ToArray();

        startGate.SetResult();
        var results = await Task.WhenAll(tasks);

        Assert.Equal(1, results.Count(r => r));
        Assert.Equal(1, results.Count(r => !r));

        await using var verifyDb = fixture.CreateDbContext();
        var savedRequests = await verifyDb.AssistanceRequests
            .AsNoTracking()
            .Where(r => r.Id == requestA.Id || r.Id == requestB.Id)
            .ToListAsync();

        Assert.Equal(1, savedRequests.Count(r => r.Status == AssistanceRequestStatus.Accepted));
        Assert.Equal(1, savedRequests.Count(r => r.Status == AssistanceRequestStatus.Searching));
    }

    [Fact]
    public async Task Accept_WhenProviderOfflineOrUnsupportedService_ShouldRejectAndLeaveRequestSearching()
    {
        await fixture.ResetDatabaseAsync();
        var now = DateTimeOffset.UtcNow;
        var request = AssistanceRequest.Create(Guid.CreateVersion7(), ServiceType.TowTruck, Origin, null, Vehicle, Money.From(100m), now);
        request.Confirm();

        var offlineProvider = Provider.Create("Offline Tow", [ServiceType.TowTruck]);
        var taxiProvider = Provider.Create("Online Taxi", [ServiceType.Taxi]);
        taxiProvider.SetAvailability(true);
        taxiProvider.UpdateLocation(Origin, now);

        await using (var setupDb = fixture.CreateDbContext())
        {
            setupDb.AssistanceRequests.Add(request);
            setupDb.Providers.AddRange(offlineProvider, taxiProvider);
            await setupDb.SaveChangesAsync();
        }

        await using (var db1 = fixture.CreateDbContext())
        {
            var useCase = new AcceptAssistanceRequestUseCase(
                new AssistanceRequestRepository(db1),
                new ProviderRepository(db1),
                new EfCoreUnitOfWork(db1, new NoOpEventPublisher()),
                TimeProvider.System);

            await Assert.ThrowsAsync<DomainException>(() =>
                useCase.ExecuteAsync(new AcceptAssistanceRequestCommand(request.Id, offlineProvider.Id)));
        }

        await using (var db2 = fixture.CreateDbContext())
        {
            var useCase = new AcceptAssistanceRequestUseCase(
                new AssistanceRequestRepository(db2),
                new ProviderRepository(db2),
                new EfCoreUnitOfWork(db2, new NoOpEventPublisher()),
                TimeProvider.System);

            await Assert.ThrowsAsync<DomainException>(() =>
                useCase.ExecuteAsync(new AcceptAssistanceRequestCommand(request.Id, taxiProvider.Id)));
        }

        await using var verifyDb = fixture.CreateDbContext();
        var savedRequest = await verifyDb.AssistanceRequests.AsNoTracking().SingleAsync(r => r.Id == request.Id);
        Assert.Equal(AssistanceRequestStatus.Searching, savedRequest.Status);
        Assert.Null(savedRequest.AcceptedProviderId);
    }

    [Fact]
    public async Task OptimisticConcurrency_WhenRequestAcceptedBeforeStaleCancelSaves_ShouldThrowConcurrencyException()
    {
        await fixture.ResetDatabaseAsync();
        var now = DateTimeOffset.UtcNow;
        var request = AssistanceRequest.Create(Guid.CreateVersion7(), ServiceType.TowTruck, Origin, null, Vehicle, Money.From(100m), now);
        request.Confirm();

        var provider = Provider.Create("Provider One", [ServiceType.TowTruck]);
        provider.SetAvailability(true);
        provider.UpdateLocation(Origin, now);

        await using (var setupDb = fixture.CreateDbContext())
        {
            setupDb.AssistanceRequests.Add(request);
            setupDb.Providers.Add(provider);
            await setupDb.SaveChangesAsync();
        }

        // Context A loads request while still Searching
        await using var cancelDb = fixture.CreateDbContext();
        var staleRequest = await new AssistanceRequestRepository(cancelDb).GetByIdAsync(request.Id);
        Assert.NotNull(staleRequest);

        // Context B accepts the request atomically in between
        await using (var acceptDb = fixture.CreateDbContext())
        {
            var acceptUseCase = new AcceptAssistanceRequestUseCase(
                new AssistanceRequestRepository(acceptDb),
                new ProviderRepository(acceptDb),
                new EfCoreUnitOfWork(acceptDb, new NoOpEventPublisher()),
                TimeProvider.System);

            var acceptResult = await acceptUseCase.ExecuteAsync(new AcceptAssistanceRequestCommand(request.Id, provider.Id));
            Assert.True(acceptResult.Accepted);
        }

        // Context A attempts to persist Cancel with stale xmin -> must fail instead of stranding provider!
        staleRequest.Cancel(now.AddSeconds(5), "Stale cancel");
        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => cancelDb.SaveChangesAsync());

        await using var verifyDb = fixture.CreateDbContext();
        var savedRequest = await verifyDb.AssistanceRequests.AsNoTracking().SingleAsync(r => r.Id == request.Id);
        var savedProvider = await verifyDb.Providers.AsNoTracking().SingleAsync(p => p.Id == provider.Id);
        Assert.Equal(AssistanceRequestStatus.Accepted, savedRequest.Status);
        Assert.Equal(request.Id, savedProvider.ActiveRequestId);
    }
}
