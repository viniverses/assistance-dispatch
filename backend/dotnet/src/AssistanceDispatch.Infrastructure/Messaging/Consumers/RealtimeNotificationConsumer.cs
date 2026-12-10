using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.Enums;
using MassTransit;

namespace AssistanceDispatch.Infrastructure.Messaging.Consumers;

public sealed class RealtimeNotificationConsumer(IDispatchNotifier notifier) :
    IConsumer<OfferSentEvent>,
    IConsumer<AssistanceRequestAcceptedEvent>,
    IConsumer<NoProviderAvailableEvent>,
    IConsumer<ServiceStartedEvent>,
    IConsumer<ServiceCompletedEvent>,
    IConsumer<AssistanceRequestCancelledEvent>,
    IConsumer<ForceDispatchSearchEvent>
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
            nameof(AssistanceRequestStatus.Accepted),
            providerId: context.Message.ProviderId,
            ct: context.CancellationToken);

    public async Task Consume(ConsumeContext<NoProviderAvailableEvent> context)
    {
        await notifier.NotifyRequestStatusChangedAsync(
            context.Message.RequestId,
            nameof(AssistanceRequestStatus.NoProviderFound),
            ct: context.CancellationToken);

        await notifier.NotifyOperatorNoProviderFoundAsync(
            context.Message.RequestId,
            context.Message.OccurredAt,
            context.CancellationToken);
    }

    public Task Consume(ConsumeContext<ServiceStartedEvent> context) =>
        notifier.NotifyRequestStatusChangedAsync(
            context.Message.RequestId,
            nameof(AssistanceRequestStatus.InProgress),
            providerId: context.Message.ProviderId,
            ct: context.CancellationToken);

    public Task Consume(ConsumeContext<ServiceCompletedEvent> context) =>
        notifier.NotifyRequestStatusChangedAsync(
            context.Message.RequestId,
            nameof(AssistanceRequestStatus.Completed),
            providerId: context.Message.ProviderId,
            finalAmount: context.Message.FinalAmount,
            currency: context.Message.Currency,
            ct: context.CancellationToken);

    public Task Consume(ConsumeContext<AssistanceRequestCancelledEvent> context) =>
        notifier.NotifyRequestStatusChangedAsync(
            context.Message.RequestId,
            nameof(AssistanceRequestStatus.Cancelled),
            ct: context.CancellationToken);

    public Task Consume(ConsumeContext<ForceDispatchSearchEvent> context) =>
        notifier.NotifyRequestStatusChangedAsync(
            context.Message.RequestId,
            nameof(AssistanceRequestStatus.Searching),
            ct: context.CancellationToken);
}
