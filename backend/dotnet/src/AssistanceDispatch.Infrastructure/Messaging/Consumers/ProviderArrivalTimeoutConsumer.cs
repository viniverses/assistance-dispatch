using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Infrastructure.Messaging.Saga;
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
        await unitOfWork.SaveChangesAsync(context.CancellationToken);

        // Publish ForceDispatchSearchEvent after saving so the DB is already Searching
        // (and within the same DB transaction when EF Core Consumer Outbox is active).
        await context.Publish(
            new ForceDispatchSearchEvent(
                request.Id,
                request.ServiceType,
                request.Origin.Latitude,
                request.Origin.Longitude,
                timeProvider.GetUtcNow(),
                ExcludedProviderId: context.Message.ProviderId),
            context.CancellationToken);

        logger.LogWarning(
            "Arrival timeout expired for request {RequestId} (provider {ProviderId}). Reopened search.",
            request.Id,
            context.Message.ProviderId);
    }
}
