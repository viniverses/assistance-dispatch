using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using MassTransit;

namespace AssistanceDispatch.Infrastructure.Messaging.Consumers;

public sealed class RealtimeNotificationConsumer(IDispatchNotifier notifier) :
    IConsumer<OfferSentEvent>,
    IConsumer<AssistanceRequestAcceptedEvent>,
    IConsumer<NoProviderAvailableEvent>,
    IConsumer<ServiceStartedEvent>,
    IConsumer<ServiceCompletedEvent>,
    IConsumer<AssistanceRequestCancelledEvent>
{
    public Task Consume(ConsumeContext<OfferSentEvent> context) =>
        notifier.NotifyOfferSentAsync(
            context.Message.RequestId,
            context.Message.ProviderId,
            context.Message.RoundNumber,
            context.Message.RadiusKilometers,
            context.CancellationToken);

    public Task Consume(ConsumeContext<AssistanceRequestAcceptedEvent> context) =>
        notifier.NotifyRequestStatusChangedAsync(
            context.Message.RequestId,
            "Accepted",
            providerId: context.Message.ProviderId,
            ct: context.CancellationToken);

    public async Task Consume(ConsumeContext<NoProviderAvailableEvent> context)
    {
        await notifier.NotifyRequestStatusChangedAsync(
            context.Message.RequestId,
            "NoProviderFound",
            ct: context.CancellationToken);

        await notifier.NotifyOperatorNoProviderFoundAsync(
            context.Message.RequestId,
            context.Message.OccurredAt,
            context.CancellationToken);
    }

    public Task Consume(ConsumeContext<ServiceStartedEvent> context) =>
        notifier.NotifyRequestStatusChangedAsync(
            context.Message.RequestId,
            "InProgress",
            providerId: context.Message.ProviderId,
            ct: context.CancellationToken);

    public Task Consume(ConsumeContext<ServiceCompletedEvent> context) =>
        notifier.NotifyRequestStatusChangedAsync(
            context.Message.RequestId,
            "Completed",
            providerId: context.Message.ProviderId,
            finalAmount: context.Message.FinalAmount,
            currency: context.Message.Currency,
            ct: context.CancellationToken);

    public Task Consume(ConsumeContext<AssistanceRequestCancelledEvent> context) =>
        notifier.NotifyRequestStatusChangedAsync(
            context.Message.RequestId,
            "Cancelled",
            ct: context.CancellationToken);
}
