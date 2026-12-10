using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.Enums;
using MassTransit;
using Microsoft.Extensions.Logging;

namespace AssistanceDispatch.Infrastructure.Messaging.Consumers;

public sealed class ProviderArrivalTimeoutConsumer(
    IAssistanceRequestRepository requestRepository,
    IProviderRepository providerRepository,
    IUnitOfWork unitOfWork,
    TimeProvider timeProvider,
    ILogger<ProviderArrivalTimeoutConsumer> logger) : IConsumer<ProviderArrivalTimeoutEvent>
{
    public async Task Consume(ConsumeContext<ProviderArrivalTimeoutEvent> context)
    {
        var request = await requestRepository.GetByIdAsync(context.Message.RequestId, context.CancellationToken);

        // Idempotent & stale-timeout safe: only reopen if still Accepted by the exact timed-out provider.
        if (request is null ||
            request.Status != AssistanceRequestStatus.Accepted ||
            request.AcceptedProviderId != context.Message.ProviderId)
        {
            return;
        }

        var provider = await providerRepository.GetByIdAsync(context.Message.ProviderId, context.CancellationToken);
        provider?.ReleaseRequest(request.Id);

        request.ReopenSearch();

        // Publish ForceDispatchSearchEvent inside the consumer outbox so the DB commits Searching
        // before Round 1 offers are dispatched and real-time clients are notified.
        await context.Publish(
            new ForceDispatchSearchEvent(
                request.Id,
                request.ServiceType,
                request.Origin.Latitude,
                request.Origin.Longitude,
                timeProvider.GetUtcNow(),
                ExcludedProviderId: context.Message.ProviderId),
            context.CancellationToken);

        await unitOfWork.SaveChangesAsync(context.CancellationToken);

        logger.LogWarning(
            "Arrival timeout expired for request {RequestId} (provider {ProviderId}). Reopened search.",
            request.Id,
            context.Message.ProviderId);
    }
}
