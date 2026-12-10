using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.ValueObjects;
using AssistanceDispatch.Infrastructure.Messaging;
using AssistanceDispatch.Infrastructure.Messaging.Consumers;
using AssistanceDispatch.Infrastructure.Messaging.Saga;
using AssistanceDispatch.Infrastructure.Persistence;
using AssistanceDispatch.Infrastructure.Persistence.Repositories;
using AssistanceDispatch.Integration.Tests.Fixtures;
using MassTransit;
using MassTransit.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace AssistanceDispatch.Integration.Tests;

[Collection(PostgresCollection.Name)]
public class DispatchSagaTests(PostgresContainerFixture fixture)
{
    [Fact]
    public async Task DispatchSaga_WithPostgresRepository_WhenRoundExpires_ShouldExpandRadiusAndIgnoreStaleTimeouts()
    {
        await fixture.ResetDatabaseAsync();

        await using var provider = new ServiceCollection()
            .Configure<DispatchOptions>(o =>
            {
                o.RoundRadiiKm = [5m, 10m];
                o.RoundTimeoutSeconds = 300;
            })
            .AddDbContext<AppDbContext>(options =>
                options.UseNpgsql(fixture.ConnectionString, npgsql => npgsql.UseNetTopologySuite()))
            .AddMassTransitTestHarness(x =>
            {
                x.AddDelayedMessageScheduler();
                x.AddSagaStateMachine<DispatchStateMachine, DispatchState>(typeof(DispatchStateSagaDefinition))
                    .EntityFrameworkRepository(r =>
                    {
                        r.ConcurrencyMode = ConcurrencyMode.Optimistic;
                        r.ExistingDbContext<AppDbContext>();
                        r.UsePostgres();
                    });
                x.UsingInMemory((context, cfg) =>
                {
                    cfg.UseDelayedMessageScheduler();
                    cfg.ConfigureEndpoints(context);
                });
            })
            .BuildServiceProvider(true);

        var harness = provider.GetRequiredService<ITestHarness>();
        await harness.Start();

        var sagaHarness = harness.GetSagaStateMachineHarness<DispatchStateMachine, DispatchState>();
        var requestId = Guid.CreateVersion7();
        var providerA = Guid.CreateVersion7();

        // 1. Request created -> Round 1 (5 km)
        await harness.Bus.Publish(new AssistanceRequestCreatedEvent(
            requestId, ServiceType.TowTruck, -23.55052, -46.633308, DateTimeOffset.UtcNow));

        Assert.True(await harness.Consumed.Any<AssistanceRequestCreatedEvent>(x => x.Context.Message.RequestId == requestId));
        Assert.True(await sagaHarness.Created.Any(x => x.CorrelationId == requestId));
        Assert.True(await harness.Published.Any<DispatchRoundStartedEvent>(x =>
            x.Context.Message.RequestId == requestId &&
            x.Context.Message.RoundNumber == 1 &&
            x.Context.Message.RadiusKilometers == 5m));

        // 2. Provider A receives offer in Round 1
        await harness.Bus.Publish(new OfferSentEvent(requestId, providerA, 1, 5m, DateTimeOffset.UtcNow));
        Assert.True(await harness.Consumed.Any<OfferSentEvent>(x => x.Context.Message.ProviderId == providerA));

        // 2b. Stale RoundTimeout (RoundNumber: 99) must be ignored and NOT advance to Round 2
        await harness.Bus.Publish(new DispatchRoundTimeoutEvent(requestId, RoundNumber: 99));
        Assert.True(await harness.Consumed.Any<DispatchRoundTimeoutEvent>(x => x.Context.Message.RoundNumber == 99));
        using (var staleCheckCts = new CancellationTokenSource(TimeSpan.FromMilliseconds(150)))
        {
            Assert.False(await harness.Published.Any<DispatchRoundStartedEvent>(
                x => x.Context.Message.RequestId == requestId && x.Context.Message.RoundNumber == 2,
                staleCheckCts.Token));
        }

        // 3. Round 1 expires -> Round 2 (10 km) excluding Provider A (RN-04)
        await harness.Bus.Publish(new DispatchRoundTimeoutEvent(requestId, RoundNumber: 1));

        Assert.True(await harness.Published.Any<OfferExpiredEvent>(x =>
            x.Context.Message.RequestId == requestId && x.Context.Message.RoundNumber == 1));
        Assert.True(await harness.Published.Any<DispatchRoundStartedEvent>(x =>
            x.Context.Message.RequestId == requestId &&
            x.Context.Message.RoundNumber == 2 &&
            x.Context.Message.RadiusKilometers == 10m &&
            x.Context.Message.ExcludedProviderIds.Contains(providerA)));

        // 4. Round 2 expires (max radius reached) -> NoProviderAvailableEvent & finalized
        await harness.Bus.Publish(new DispatchRoundTimeoutEvent(requestId, RoundNumber: 2));

        Assert.True(await harness.Published.Any<NoProviderAvailableEvent>(x =>
            x.Context.Message.RequestId == requestId));

        // 5. Late OfferDeclined after finalization must be discarded without faulting
        await harness.Bus.Publish(new OfferDeclinedEvent(requestId, providerA, DateTimeOffset.UtcNow));
        Assert.True(await harness.Consumed.Any<OfferDeclinedEvent>(x => x.Context.Message.RequestId == requestId));
        using (var faultCheckCts = new CancellationTokenSource(TimeSpan.FromMilliseconds(150)))
        {
            Assert.False(await harness.Published.Any<Fault<OfferDeclinedEvent>>(faultCheckCts.Token));
        }
    }

    [Fact]
    public async Task ProviderArrivalTimeout_ShouldReopenInDbAndRestartRoundOneExcludingOnlyTimedOutProvider()
    {
        await fixture.ResetDatabaseAsync();
        var now = DateTimeOffset.UtcNow;

        var request = AssistanceRequest.Create(
            Guid.CreateVersion7(),
            ServiceType.TowTruck,
            Location.Create(-23.55052, -46.633308),
            destination: null,
            VehicleInfo.Create("ABC1D23", "Corolla"),
            Money.From(100m),
            now.AddMinutes(-35));
        request.Confirm();

        var timedOutProvider = Provider.Create("Flaky Tow", [ServiceType.TowTruck]);
        timedOutProvider.SetAvailability(true);
        timedOutProvider.UpdateLocation(Location.Create(-23.55, -46.63), now.AddMinutes(-35));

        var otherNearbyProvider = Provider.Create("Reliable Tow", [ServiceType.TowTruck]);
        otherNearbyProvider.SetAvailability(true);
        otherNearbyProvider.UpdateLocation(Location.Create(-23.55, -46.63), now);

        await using (var setupDb = fixture.CreateDbContext())
        {
            setupDb.AssistanceRequests.Add(request);
            setupDb.Providers.AddRange(timedOutProvider, otherNearbyProvider);
            await setupDb.SaveChangesAsync();

            request.Accept(timedOutProvider.Id, now.AddMinutes(-31));
            timedOutProvider.AssignRequest(request.Id, ServiceType.TowTruck);
            await setupDb.SaveChangesAsync();
        }

        await using var serviceProvider = new ServiceCollection()
            .Configure<DispatchOptions>(o =>
            {
                o.RoundRadiiKm = [5m, 10m];
                o.RoundTimeoutSeconds = 300;
                o.ArrivalTimeoutMinutes = 30;
            })
            .AddSingleton(TimeProvider.System)
            .AddDbContext<AppDbContext>(options =>
                options.UseNpgsql(fixture.ConnectionString, npgsql => npgsql.UseNetTopologySuite()))
            .AddScoped<IEventPublisher, NoOpEventPublisher>()
            .AddScoped<IUnitOfWork, EfCoreUnitOfWork>()
            .AddScoped<IAssistanceRequestRepository, AssistanceRequestRepository>()
            .AddScoped<IProviderRepository, ProviderRepository>()
            .AddSingleton<ILogger<ProviderArrivalTimeoutConsumer>>(NullLogger<ProviderArrivalTimeoutConsumer>.Instance)
            .AddMassTransitTestHarness(x =>
            {
                x.AddDelayedMessageScheduler();
                x.AddConsumer<ProviderArrivalTimeoutConsumer>();
                x.AddSagaStateMachine<DispatchStateMachine, DispatchState>(typeof(DispatchStateSagaDefinition))
                    .EntityFrameworkRepository(r =>
                    {
                        r.ConcurrencyMode = ConcurrencyMode.Optimistic;
                        r.ExistingDbContext<AppDbContext>();
                        r.UsePostgres();
                    });
                x.UsingInMemory((context, cfg) =>
                {
                    cfg.UseDelayedMessageScheduler();
                    cfg.ConfigureEndpoints(context);
                });
            })
            .BuildServiceProvider(true);

        var harness = serviceProvider.GetRequiredService<ITestHarness>();
        await harness.Start();

        var sagaHarness = harness.GetSagaStateMachineHarness<DispatchStateMachine, DispatchState>();

        // Drive saga into WaitingProviderArrival with both providers notified in original Round 1
        await harness.Bus.Publish(new AssistanceRequestCreatedEvent(
            request.Id, ServiceType.TowTruck, request.Origin.Latitude, request.Origin.Longitude, now));
        Assert.True(await harness.Consumed.Any<AssistanceRequestCreatedEvent>(x => x.Context.Message.RequestId == request.Id));

        await harness.Bus.Publish(new OfferSentEvent(request.Id, timedOutProvider.Id, 1, 5m, now));
        Assert.True(await harness.Consumed.Any<OfferSentEvent>(x => x.Context.Message.ProviderId == timedOutProvider.Id));

        await harness.Bus.Publish(new OfferSentEvent(request.Id, otherNearbyProvider.Id, 1, 5m, now));
        Assert.True(await harness.Consumed.Any<OfferSentEvent>(x => x.Context.Message.ProviderId == otherNearbyProvider.Id));

        await harness.Bus.Publish(new AssistanceRequestAcceptedEvent(request.Id, timedOutProvider.Id, now));
        Assert.True(await harness.Consumed.Any<AssistanceRequestAcceptedEvent>(x => x.Context.Message.RequestId == request.Id));

        // 1. Stale arrival timeout for a DIFFERENT provider must be ignored
        await harness.Bus.Publish(new ProviderArrivalTimeoutEvent(request.Id, Guid.CreateVersion7()));
        Assert.True(await harness.Consumed.Any<ProviderArrivalTimeoutEvent>(x => x.Context.Message.ProviderId != timedOutProvider.Id));

        await using (var checkDb = fixture.CreateDbContext())
        {
            var stillAccepted = await checkDb.AssistanceRequests.AsNoTracking().SingleAsync(r => r.Id == request.Id);
            Assert.Equal(AssistanceRequestStatus.Accepted, stillAccepted.Status);
        }

        // 2. Real arrival timeout for timedOutProvider reopens DB and starts Round 1 excluding only timedOutProvider
        await harness.Bus.Publish(new ProviderArrivalTimeoutEvent(request.Id, timedOutProvider.Id));

        Assert.True(await harness.Published.Any<ForceDispatchSearchEvent>(x =>
            x.Context.Message.RequestId == request.Id &&
            x.Context.Message.ExcludedProviderId == timedOutProvider.Id));

        Assert.True(await harness.Published.Any<DispatchRoundStartedEvent>(x =>
            x.Context.Message.RequestId == request.Id &&
            x.Context.Message.RoundNumber == 1 &&
            x.Context.Message.ExcludedProviderIds.Contains(timedOutProvider.Id) &&
            !x.Context.Message.ExcludedProviderIds.Contains(otherNearbyProvider.Id)));

        await using var verifyDb = fixture.CreateDbContext();
        var reopenedRequest = await verifyDb.AssistanceRequests.AsNoTracking().SingleAsync(r => r.Id == request.Id);
        var releasedProvider = await verifyDb.Providers.AsNoTracking().SingleAsync(p => p.Id == timedOutProvider.Id);
        Assert.Equal(AssistanceRequestStatus.Searching, reopenedRequest.Status);
        Assert.Null(reopenedRequest.AcceptedProviderId);
        Assert.Null(releasedProvider.ActiveRequestId);
    }

    [Fact]
    public async Task NoProviderAvailableConsumer_WhenDeliveredTwice_ShouldBeIdempotent()
    {
        await fixture.ResetDatabaseAsync();
        var request = AssistanceRequest.Create(
            Guid.CreateVersion7(),
            ServiceType.TowTruck,
            Location.Create(-23.55052, -46.633308),
            destination: null,
            VehicleInfo.Create("XYZ9A88", "VW Gol"),
            Money.From(95m),
            DateTimeOffset.UtcNow);
        request.Confirm();

        await using (var setupDb = fixture.CreateDbContext())
        {
            setupDb.AssistanceRequests.Add(request);
            await setupDb.SaveChangesAsync();
        }

        await using var serviceProvider = new ServiceCollection()
            .AddMassTransitTestHarness(x =>
            {
                x.AddConsumer<NoProviderAvailableConsumer>();
            })
            .AddScoped(_ => fixture.CreateDbContext())
            .AddScoped<IEventPublisher, NoOpEventPublisher>()
            .AddScoped<IUnitOfWork, EfCoreUnitOfWork>()
            .AddScoped<IAssistanceRequestRepository, AssistanceRequestRepository>()
            .AddSingleton<ILogger<NoProviderAvailableConsumer>>(NullLogger<NoProviderAvailableConsumer>.Instance)
            .BuildServiceProvider(true);

        var harness = serviceProvider.GetRequiredService<ITestHarness>();
        await harness.Start();

        var firstEvent = new NoProviderAvailableEvent(request.Id, DateTimeOffset.UtcNow);
        var duplicateEvent = new NoProviderAvailableEvent(request.Id, DateTimeOffset.UtcNow.AddSeconds(1));

        // Deterministic: await first delivery before publishing duplicate
        await harness.Bus.Publish(firstEvent);
        Assert.True(await harness.Consumed.Any<NoProviderAvailableEvent>(x => x.Context.Message.OccurredAt == firstEvent.OccurredAt));

        await harness.Bus.Publish(duplicateEvent);
        Assert.True(await harness.Consumed.Any<NoProviderAvailableEvent>(x => x.Context.Message.OccurredAt == duplicateEvent.OccurredAt));

        Assert.False(await harness.Consumed.Any<Fault<NoProviderAvailableEvent>>());

        await using var verifyDb = fixture.CreateDbContext();
        var saved = await verifyDb.AssistanceRequests.AsNoTracking().SingleAsync(r => r.Id == request.Id);
        Assert.Equal(AssistanceRequestStatus.NoProviderFound, saved.Status);
    }
}
