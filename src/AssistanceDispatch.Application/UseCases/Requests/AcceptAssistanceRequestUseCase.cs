using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Application.UseCases.Requests;

public sealed record AcceptAssistanceRequestCommand(Guid RequestId, Guid ProviderId);

public sealed record AcceptAssistanceRequestResult(bool Accepted, string Message);

public sealed class AcceptAssistanceRequestUseCase(
    IAssistanceRequestRepository requestRepository,
    IProviderRepository providerRepository,
    IEventPublisher eventPublisher,
    IUnitOfWork unitOfWork,
    TimeProvider timeProvider)
{
    public async Task<AcceptAssistanceRequestResult> ExecuteAsync(
        AcceptAssistanceRequestCommand command,
        CancellationToken ct = default)
    {
        var provider = await providerRepository.GetByIdAsync(command.ProviderId, ct)
            ?? throw new DomainException($"Provider {command.ProviderId} was not found.");

        if (provider.ActiveRequestId is not null)
        {
            throw new DomainException("Provider already has an active request.");
        }

        var now = timeProvider.GetUtcNow();
        var accepted = await requestRepository.TryAcceptAtomicallyAsync(
            command.RequestId,
            command.ProviderId,
            now,
            ct);

        if (!accepted)
        {
            return new AcceptAssistanceRequestResult(false, "Offer is no longer available.");
        }

        provider.AssignRequest(command.RequestId);

        await eventPublisher.PublishAsync(
            new AssistanceRequestAcceptedEvent(command.RequestId, command.ProviderId, now),
            ct);

        await unitOfWork.SaveChangesAsync(ct);

        return new AcceptAssistanceRequestResult(true, "Request accepted successfully.");
    }
}
