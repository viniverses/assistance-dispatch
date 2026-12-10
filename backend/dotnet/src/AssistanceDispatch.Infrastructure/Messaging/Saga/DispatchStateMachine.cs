using AssistanceDispatch.Application.Messaging;
using MassTransit;
using Microsoft.Extensions.Options;

namespace AssistanceDispatch.Infrastructure.Messaging.Saga;

public sealed class DispatchStateMachine : MassTransitStateMachine<DispatchState>
{
    public State Searching { get; private set; } = null!;
    public State WaitingProviderArrival { get; private set; } = null!;

    public Event<AssistanceRequestCreatedEvent> RequestCreated { get; private set; } = null!;
    public Event<OfferSentEvent> OfferSent { get; private set; } = null!;
    public Event<OfferDeclinedEvent> OfferDeclined { get; private set; } = null!;
    public Event<AssistanceRequestAcceptedEvent> RequestAccepted { get; private set; } = null!;
    public Event<ServiceStartedEvent> ServiceStarted { get; private set; } = null!;
    public Event<AssistanceRequestCancelledEvent> RequestCancelled { get; private set; } = null!;
    public Event<ForceDispatchSearchEvent> ForceDispatchSearch { get; private set; } = null!;

    public Schedule<DispatchState, DispatchRoundTimeoutEvent> RoundTimeout { get; private set; } = null!;
    public Schedule<DispatchState, ProviderArrivalTimeoutEvent> ArrivalTimeout { get; private set; } = null!;

    public DispatchStateMachine(IOptions<DispatchOptions> optionsAccessor)
    {
        var options = optionsAccessor.Value;
        var radii = options.RoundRadiiKm.Length > 0 ? options.RoundRadiiKm : [5m, 10m, 15m, 20m];

        InstanceState(x => x.CurrentState);

        Event(() => RequestCreated, x => x.CorrelateById(ctx => ctx.Message.RequestId));
        Event(() => OfferSent, x => x.CorrelateById(ctx => ctx.Message.RequestId));
        Event(() => OfferDeclined, x => x.CorrelateById(ctx => ctx.Message.RequestId));
        Event(() => RequestAccepted, x => x.CorrelateById(ctx => ctx.Message.RequestId));
        Event(() => ServiceStarted, x => x.CorrelateById(ctx => ctx.Message.RequestId));
        Event(() => RequestCancelled, x => x.CorrelateById(ctx => ctx.Message.RequestId));
        Event(() => ForceDispatchSearch, x => x.CorrelateById(ctx => ctx.Message.RequestId));

        Schedule(() => RoundTimeout, x => x.RoundTimeoutTokenId, s =>
        {
            s.Delay = TimeSpan.FromSeconds(options.RoundTimeoutSeconds);
            s.Received = r => r.CorrelateById(ctx => ctx.Message.RequestId);
        });

        Schedule(() => ArrivalTimeout, x => x.ArrivalTimeoutTokenId, s =>
        {
            s.Delay = TimeSpan.FromMinutes(options.ArrivalTimeoutMinutes);
            s.Received = r => r.CorrelateById(ctx => ctx.Message.RequestId);
        });

        Initially(
            When(RequestCreated)
                .Then(ctx =>
                {
                    ctx.Saga.ServiceType = ctx.Message.ServiceType;
                    ctx.Saga.OriginLatitude = ctx.Message.OriginLatitude;
                    ctx.Saga.OriginLongitude = ctx.Message.OriginLongitude;
                    ctx.Saga.CurrentRound = 0;
                    ctx.Saga.NotifiedProviderIds = [];
                })
                .Publish(ctx => new DispatchRoundStartedEvent(
                    ctx.Saga.CorrelationId,
                    RoundNumber: 1,
                    RadiusKilometers: radii[0],
                    ctx.Saga.ServiceType,
                    ctx.Saga.OriginLatitude,
                    ctx.Saga.OriginLongitude,
                    ctx.Saga.NotifiedProviderIds.ToArray()))
                .Schedule(RoundTimeout, ctx => new DispatchRoundTimeoutEvent(ctx.Saga.CorrelationId, RoundNumber: 1))
                .TransitionTo(Searching),

            When(ForceDispatchSearch)
                .Then(ctx =>
                {
                    ctx.Saga.ServiceType = ctx.Message.ServiceType;
                    ctx.Saga.OriginLatitude = ctx.Message.OriginLatitude;
                    ctx.Saga.OriginLongitude = ctx.Message.OriginLongitude;
                    ctx.Saga.CurrentRound = 0;
                    ctx.Saga.AcceptedProviderId = null;
                    ctx.Saga.NotifiedProviderIds = [];
                })
                .Publish(ctx => new DispatchRoundStartedEvent(
                    ctx.Saga.CorrelationId,
                    RoundNumber: 1,
                    RadiusKilometers: radii[0],
                    ctx.Saga.ServiceType,
                    ctx.Saga.OriginLatitude,
                    ctx.Saga.OriginLongitude,
                    ctx.Saga.NotifiedProviderIds.ToArray()))
                .Schedule(RoundTimeout, ctx => new DispatchRoundTimeoutEvent(ctx.Saga.CorrelationId, RoundNumber: 1))
                .TransitionTo(Searching));

        During(Searching,
            When(OfferSent)
                .Then(ctx =>
                {
                    if (!ctx.Saga.NotifiedProviderIds.Contains(ctx.Message.ProviderId))
                    {
                        ctx.Saga.NotifiedProviderIds.Add(ctx.Message.ProviderId);
                    }
                }),

            When(OfferDeclined)
                .Then(_ =>
                {
                    // Offer remains open for other eligible providers until accepted or round timeout expires.
                }),

            When(RoundTimeout.Received)
                .Publish(ctx => new OfferExpiredEvent(
                    ctx.Saga.CorrelationId,
                    ctx.Message.RoundNumber,
                    DateTimeOffset.UtcNow))
                .IfElse(
                    ctx => ctx.Saga.CurrentRound + 1 < radii.Length,
                    nextRound => nextRound
                        .Then(ctx => ctx.Saga.CurrentRound++)
                        .Publish(ctx => new DispatchRoundStartedEvent(
                            ctx.Saga.CorrelationId,
                            RoundNumber: ctx.Saga.CurrentRound + 1,
                            RadiusKilometers: radii[ctx.Saga.CurrentRound],
                            ctx.Saga.ServiceType,
                            ctx.Saga.OriginLatitude,
                            ctx.Saga.OriginLongitude,
                            ctx.Saga.NotifiedProviderIds.ToArray()))
                        .Schedule(RoundTimeout, ctx => new DispatchRoundTimeoutEvent(
                            ctx.Saga.CorrelationId,
                            RoundNumber: ctx.Saga.CurrentRound + 1)),
                    exhausted => exhausted
                        .Publish(ctx => new NoProviderAvailableEvent(
                            ctx.Saga.CorrelationId,
                            DateTimeOffset.UtcNow))
                        .Finalize()),

            When(RequestAccepted)
                .Unschedule(RoundTimeout)
                .Then(ctx => ctx.Saga.AcceptedProviderId = ctx.Message.ProviderId)
                .Schedule(ArrivalTimeout, ctx => new ProviderArrivalTimeoutEvent(
                    ctx.Saga.CorrelationId,
                    ctx.Message.ProviderId))
                .TransitionTo(WaitingProviderArrival),

            When(RequestCancelled)
                .Unschedule(RoundTimeout)
                .Finalize());

        During(WaitingProviderArrival,
            When(ServiceStarted)
                .Unschedule(ArrivalTimeout)
                .Finalize(),

            When(RequestCancelled)
                .Unschedule(ArrivalTimeout)
                .Finalize(),

            When(ForceDispatchSearch)
                .Unschedule(ArrivalTimeout)
                .Then(ctx =>
                {
                    ctx.Saga.AcceptedProviderId = null;
                    ctx.Saga.CurrentRound = 0;
                    ctx.Saga.NotifiedProviderIds = [];
                })
                .Publish(ctx => new DispatchRoundStartedEvent(
                    ctx.Saga.CorrelationId,
                    RoundNumber: 1,
                    RadiusKilometers: radii[0],
                    ctx.Saga.ServiceType,
                    ctx.Saga.OriginLatitude,
                    ctx.Saga.OriginLongitude,
                    ctx.Saga.NotifiedProviderIds.ToArray()))
                .Schedule(RoundTimeout, ctx => new DispatchRoundTimeoutEvent(ctx.Saga.CorrelationId, RoundNumber: 1))
                .TransitionTo(Searching),

            When(ArrivalTimeout.Received)
                .Then(ctx =>
                {
                    ctx.Saga.AcceptedProviderId = null;
                    ctx.Saga.CurrentRound = 0;
                })
                .Publish(ctx => new DispatchRoundStartedEvent(
                    ctx.Saga.CorrelationId,
                    RoundNumber: 1,
                    RadiusKilometers: radii[0],
                    ctx.Saga.ServiceType,
                    ctx.Saga.OriginLatitude,
                    ctx.Saga.OriginLongitude,
                    ctx.Saga.NotifiedProviderIds.ToArray()))
                .Schedule(RoundTimeout, ctx => new DispatchRoundTimeoutEvent(ctx.Saga.CorrelationId, RoundNumber: 1))
                .TransitionTo(Searching));

        SetCompletedWhenFinalized();
    }
}
