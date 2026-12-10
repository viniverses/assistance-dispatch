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
        Event(() => ForceDispatchSearch, x => x.CorrelateById(ctx => ctx.Message.RequestId));
        Event(() => RequestAccepted, x =>
        {
            x.CorrelateById(ctx => ctx.Message.RequestId);
            x.OnMissingInstance(m => m.Discard());
        });
        Event(() => OfferSent, x =>
        {
            x.CorrelateById(ctx => ctx.Message.RequestId);
            x.OnMissingInstance(m => m.Discard());
        });
        Event(() => OfferDeclined, x =>
        {
            x.CorrelateById(ctx => ctx.Message.RequestId);
            x.OnMissingInstance(m => m.Discard());
        });
        Event(() => ServiceStarted, x =>
        {
            x.CorrelateById(ctx => ctx.Message.RequestId);
            x.OnMissingInstance(m => m.Discard());
        });
        Event(() => RequestCancelled, x =>
        {
            x.CorrelateById(ctx => ctx.Message.RequestId);
            x.OnMissingInstance(m => m.Discard());
        });

        Schedule(() => RoundTimeout, x => x.RoundTimeoutTokenId, s =>
        {
            s.Delay = TimeSpan.FromSeconds(options.RoundTimeoutSeconds);
            s.Received = r =>
            {
                r.CorrelateById(ctx => ctx.Message.RequestId);
                r.OnMissingInstance(m => m.Discard());
            };
        });

        Schedule(() => ArrivalTimeout, x => x.ArrivalTimeoutTokenId, s =>
        {
            s.Delay = TimeSpan.FromMinutes(options.ArrivalTimeoutMinutes);
            s.Received = r =>
            {
                r.CorrelateById(ctx => ctx.Message.RequestId);
                r.OnMissingInstance(m => m.Discard());
            };
        });

        Initially(
            StartRoundOne(
                When(RequestCreated)
                    .Then(ctx =>
                    {
                        ctx.Saga.ServiceType = ctx.Message.ServiceType;
                        ctx.Saga.OriginLatitude = ctx.Message.OriginLatitude;
                        ctx.Saga.OriginLongitude = ctx.Message.OriginLongitude;
                        ctx.Saga.CurrentRound = 0;
                        ctx.Saga.AcceptedProviderId = null;
                        ctx.Saga.NotifiedProviderIds = [];
                    }),
                radii[0]),

            StartRoundOne(
                When(ForceDispatchSearch)
                    .Then(ctx =>
                    {
                        ctx.Saga.ServiceType = ctx.Message.ServiceType;
                        ctx.Saga.OriginLatitude = ctx.Message.OriginLatitude;
                        ctx.Saga.OriginLongitude = ctx.Message.OriginLongitude;
                        ctx.Saga.CurrentRound = 0;
                        ctx.Saga.AcceptedProviderId = null;
                        ctx.Saga.NotifiedProviderIds = ctx.Message.ExcludedProviderId.HasValue
                            ? [ctx.Message.ExcludedProviderId.Value]
                            : [];
                    }),
                radii[0]));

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

            When(RoundTimeout.Received, ctx => ctx.Message.RoundNumber == ctx.Saga.CurrentRound + 1)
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

            When(RoundTimeout.Received, ctx => ctx.Message.RoundNumber != ctx.Saga.CurrentRound + 1)
                .Then(_ => { /* Ignore stale round timeout from an earlier search attempt. */ }),

            When(RequestAccepted)
                .Unschedule(RoundTimeout)
                .Then(ctx => ctx.Saga.AcceptedProviderId = ctx.Message.ProviderId)
                .Schedule(ArrivalTimeout, ctx => new ProviderArrivalTimeoutEvent(
                    ctx.Saga.CorrelationId,
                    ctx.Message.ProviderId))
                .TransitionTo(WaitingProviderArrival),

            StartRoundOne(
                When(ForceDispatchSearch)
                    .Unschedule(RoundTimeout)
                    .Then(ctx =>
                    {
                        ctx.Saga.AcceptedProviderId = null;
                        ctx.Saga.CurrentRound = 0;
                        ctx.Saga.NotifiedProviderIds = ctx.Message.ExcludedProviderId.HasValue
                            ? [ctx.Message.ExcludedProviderId.Value]
                            : [];
                    }),
                radii[0]),

            When(RequestCancelled)
                .Unschedule(RoundTimeout)
                .Finalize(),

            Ignore(ArrivalTimeout.Received));

        During(WaitingProviderArrival,
            When(ServiceStarted)
                .Unschedule(ArrivalTimeout)
                .Finalize(),

            When(RequestCancelled)
                .Unschedule(ArrivalTimeout)
                .Finalize(),

            StartRoundOne(
                When(ForceDispatchSearch)
                    .Unschedule(ArrivalTimeout)
                    .Then(ctx =>
                    {
                        ctx.Saga.AcceptedProviderId = null;
                        ctx.Saga.CurrentRound = 0;
                        ctx.Saga.NotifiedProviderIds = ctx.Message.ExcludedProviderId.HasValue
                            ? [ctx.Message.ExcludedProviderId.Value]
                            : [];
                    }),
                radii[0]),

            // ProviderArrivalTimeoutConsumer transitions the DB to Searching first and then publishes
            // ForceDispatchSearchEvent, avoiding any race between DB update and Round 1 offers.
            Ignore(ArrivalTimeout.Received),
            Ignore(OfferSent),
            Ignore(OfferDeclined),
            Ignore(RoundTimeout.Received));

        SetCompletedWhenFinalized();
    }

    private EventActivityBinder<DispatchState, TEvent> StartRoundOne<TEvent>(
        EventActivityBinder<DispatchState, TEvent> binder,
        decimal initialRadius)
        where TEvent : class
    {
        return binder
            .Publish(ctx => new DispatchRoundStartedEvent(
                ctx.Saga.CorrelationId,
                RoundNumber: 1,
                RadiusKilometers: initialRadius,
                ctx.Saga.ServiceType,
                ctx.Saga.OriginLatitude,
                ctx.Saga.OriginLongitude,
                ctx.Saga.NotifiedProviderIds.ToArray()))
            .Schedule(RoundTimeout, ctx => new DispatchRoundTimeoutEvent(ctx.Saga.CorrelationId, RoundNumber: 1))
            .TransitionTo(Searching);
    }
}
