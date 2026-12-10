using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.Enums;
using MassTransit;
using Microsoft.Extensions.Logging;

namespace AssistanceDispatch.Infrastructure.Messaging.Consumers;

public sealed class NoProviderAvailableConsumer(
    IAssistanceRequestRepository requestRepository,
    IUnitOfWork unitOfWork,
    ILogger<NoProviderAvailableConsumer> logger) : IConsumer<NoProviderAvailableEvent>
{
    public async Task Consume(ConsumeContext<NoProviderAvailableEvent> context)
    {
        var request = await requestRepository.GetByIdAsync(context.Message.RequestId, context.CancellationToken);

        // Idempotent: ignore if request was already accepted, cancelled, or marked NoProviderFound
        if (request is null || request.Status != AssistanceRequestStatus.Searching)
        {
            return;
        }

        request.MarkNoProviderFound();
        await unitOfWork.SaveChangesAsync(context.CancellationToken);

        logger.LogWarning(
            "Request {RequestId} transitioned to NoProviderFound after exhausting all dispatch rounds.",
            request.Id);
    }
}
