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
    ILogger<ProviderArrivalTimeoutConsumer> logger) : IConsumer<ProviderArrivalTimeoutEvent>
{
    public async Task Consume(ConsumeContext<ProviderArrivalTimeoutEvent> context)
    {
        var request = await requestRepository.GetByIdAsync(context.Message.RequestId, context.CancellationToken);

        // Idempotent: ignore if provider already started service or request was cancelled
        if (request is null || request.Status != AssistanceRequestStatus.Accepted)
        {
            return;
        }

        var provider = await providerRepository.GetByIdAsync(context.Message.ProviderId, context.CancellationToken);
        provider?.ReleaseRequest(request.Id);

        request.ReopenSearch();
        await unitOfWork.SaveChangesAsync(context.CancellationToken);

        logger.LogWarning(
            "Arrival timeout expired for request {RequestId} (provider {ProviderId}). Reopened search.",
            request.Id,
            context.Message.ProviderId);
    }
}
