using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.ValueObjects;
using AssistanceDispatch.Infrastructure.Messaging;
using AssistanceDispatch.Infrastructure.Messaging.Consumers;
using AssistanceDispatch.Infrastructure.Messaging.Saga;
using AssistanceDispatch.Infrastructure.Persistence.Repositories;
using AssistanceDispatch.Integration.Tests.Fixtures;
using MassTransit;
using MassTransit.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace AssistanceDispatch.Integration.Tests;

[Collection(PostgresCollection.Name)]
public class DispatchSagaTests(PostgresContainerFixture fixture)
{
    [Fact]
    public async Task DispatchSaga_WhenRoundExpires_ShouldExpandRadiusAndExcludeNotifiedProviders()
    {
        await using var provider = new ServiceCollection()
            .Configure<DispatchOptions>(o =>
            {
                o.RoundRadiiKm = [5m, 10m];
                o.RoundTimeoutSeconds = 300;
            })
            .AddMassTransitTestHarness(x =>
            {
                x.AddDelayedMessageScheduler();
                x.AddSagaStateMachine<DispatchStateMachine, DispatchState>();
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

        Assert.True(await sagaHarness.Created.Any(x => x.CorrelationId == requestId));
        Assert.True(await harness.Published.Any<DispatchRoundStartedEvent>(x =>
            x.Context.Message.RequestId == requestId &&
            x.Context.Message.RoundNumber == 1 &&
            x.Context.Message.RadiusKilometers == 5m));

        // 2. Provider A receives offer in Round 1
        await harness.Bus.Publish(new OfferSentEvent(requestId, providerA, 1, 5m, DateTimeOffset.UtcNow));
        Assert.True(await sagaHarness.Consumed.Any<OfferSentEvent>(x => x.Context.Message.ProviderId == providerA));

        // 3. Round 1 expires -> Round 2 (10 km) excluding Provider A (RN-04)
        await harness.Bus.Publish(new DispatchRoundTimeoutEvent(requestId, RoundNumber: 1));

        Assert.True(await harness.Published.Any<OfferExpiredEvent>(x =>
            x.Context.Message.RequestId == requestId && x.Context.Message.RoundNumber == 1));
        Assert.True(await harness.Published.Any<DispatchRoundStartedEvent>(x =>
            x.Context.Message.RequestId == requestId &&
            x.Context.Message.RoundNumber == 2 &&
            x.Context.Message.RadiusKilometers == 10m &&
            x.Context.Message.ExcludedProviderIds.Contains(providerA)));

        // 4. Round 2 expires (max radius reached) -> NoProviderAvailableEvent
        await harness.Bus.Publish(new DispatchRoundTimeoutEvent(requestId, RoundNumber: 2));

        Assert.True(await harness.Published.Any<NoProviderAvailableEvent>(x =>
            x.Context.Message.RequestId == requestId));
    }

    [Fact]
    public async Task DispatchSaga_WhenOperatorForcesNewSearch_ShouldRestartAtRoundOne()
    {
        await using var provider = new ServiceCollection()
            .Configure<DispatchOptions>(o =>
            {
                o.RoundRadiiKm = [5m, 10m];
                o.RoundTimeoutSeconds = 300;
            })
            .AddMassTransitTestHarness(x =>
            {
                x.AddDelayedMessageScheduler();
                x.AddSagaStateMachine<DispatchStateMachine, DispatchState>();
                x.UsingInMemory((context, cfg) =>
                {
                    cfg.UseDelayedMessageScheduler();
                    cfg.ConfigureEndpoints(context);
                });
            })
            .BuildServiceProvider(true);

        var harness = provider.GetRequiredService<ITestHarness>();
        await harness.Start();

        var requestId = Guid.CreateVersion7();

        await harness.Bus.Publish(new ForceDispatchSearchEvent(
            requestId, ServiceType.TowTruck, -23.55052, -46.633308, DateTimeOffset.UtcNow));

        Assert.True(await harness.Published.Any<DispatchRoundStartedEvent>(x =>
            x.Context.Message.RequestId == requestId &&
            x.Context.Message.RoundNumber == 1 &&
            x.Context.Message.RadiusKilometers == 5m &&
            x.Context.Message.ExcludedProviderIds.Count == 0));
    }

    [Fact]
    public async Task NoProviderAvailableConsumer_WhenDeliveredTwice_ShouldBeIdempotent()
    {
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
            .AddScoped<AssistanceDispatch.Application.Interfaces.IUnitOfWork>(sp => sp.GetRequiredService<AssistanceDispatch.Infrastructure.Persistence.AppDbContext>())
            .AddScoped<AssistanceDispatch.Application.Interfaces.IAssistanceRequestRepository, AssistanceRequestRepository>()
            .AddSingleton<Microsoft.Extensions.Logging.ILogger<NoProviderAvailableConsumer>>(
                NullLogger<NoProviderAvailableConsumer>.Instance)
            .BuildServiceProvider(true);

        var harness = serviceProvider.GetRequiredService<ITestHarness>();
        await harness.Start();

        var evt = new NoProviderAvailableEvent(request.Id, DateTimeOffset.UtcNow);

        // Deliver twice to simulate duplicate message delivery
        await harness.Bus.Publish(evt);
        await harness.Bus.Publish(evt);

        Assert.True(await harness.Consumed.Any<NoProviderAvailableEvent>(x => x.Context.Message.RequestId == request.Id));
        await Task.Delay(250);

        Assert.False(await harness.Consumed.Any<Fault<NoProviderAvailableEvent>>());

        await using var verifyDb = fixture.CreateDbContext();
        var saved = await verifyDb.AssistanceRequests.AsNoTracking().SingleAsync(r => r.Id == request.Id);
        Assert.Equal(AssistanceRequestStatus.NoProviderFound, saved.Status);
    }
}
