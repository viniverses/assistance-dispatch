using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Application.UseCases.Requests;

public sealed record DeclineOfferCommand(Guid RequestId, Guid ProviderId);

public sealed class DeclineOfferUseCase(
    IAssistanceRequestRepository requestRepository,
    IEventPublisher eventPublisher,
    IUnitOfWork unitOfWork,
    TimeProvider timeProvider)
{
    public async Task ExecuteAsync(DeclineOfferCommand command, CancellationToken ct = default)
    {
        var request = await requestRepository.GetByIdAsync(command.RequestId, ct)
            ?? throw new DomainException($"Assistance request {command.RequestId} was not found.");

        if (request.Status != AssistanceRequestStatus.Searching)
        {
            throw new DomainException("Offer can only be declined while the request is in Searching status.");
        }

        await eventPublisher.PublishAsync(
            new OfferDeclinedEvent(command.RequestId, command.ProviderId, timeProvider.GetUtcNow()),
            ct);

        await unitOfWork.SaveChangesAsync(ct);
    }
}
