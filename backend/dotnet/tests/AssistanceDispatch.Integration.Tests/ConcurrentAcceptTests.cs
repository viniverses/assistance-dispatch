using AssistanceDispatch.Application.UseCases.Requests;
using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;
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

        // Act: 5 providers attempt to accept the same request simultaneously on separate DbContexts
        var tasks = providers.Select(async provider =>
        {
            await using var db = fixture.CreateDbContext();
            var useCase = new AcceptAssistanceRequestUseCase(
                new AssistanceRequestRepository(db),
                new ProviderRepository(db),
                new NoOpEventPublisher(),
                db,
                TimeProvider.System);

            return (provider.Id, Result: await useCase.ExecuteAsync(new AcceptAssistanceRequestCommand(request.Id, provider.Id)));
        });

        var outcomes = await Task.WhenAll(tasks);

        // Assert: exactly 1 winner and 4 rejected with Accepted = false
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

        var requestIds = new[] { requestA.Id, requestB.Id };
        var tasks = requestIds.Select(async requestId =>
        {
            await using var db = fixture.CreateDbContext();
            var useCase = new AcceptAssistanceRequestUseCase(
                new AssistanceRequestRepository(db),
                new ProviderRepository(db),
                new NoOpEventPublisher(),
                db,
                TimeProvider.System);

            try
            {
                var result = await useCase.ExecuteAsync(new AcceptAssistanceRequestCommand(requestId, provider.Id));
                return result.Accepted;
            }
            catch (DomainException)
            {
                return false;
            }
        });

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
}
