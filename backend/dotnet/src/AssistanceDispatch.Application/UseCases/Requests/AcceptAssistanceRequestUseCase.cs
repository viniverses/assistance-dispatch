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
        await using var transaction = await unitOfWork.BeginTransactionAsync(ct);

        var providerAssigned = await providerRepository.TryAssignRequestAtomicallyAsync(
            command.ProviderId,
            command.RequestId,
            ct);

        if (!providerAssigned)
        {
            await transaction.RollbackAsync(ct);

            var provider = await providerRepository.GetByIdAsync(command.ProviderId, ct);
            if (provider is null)
            {
                throw new DomainException($"Provider {command.ProviderId} was not found.");
            }

            throw new DomainException("Provider already has an active request.");
        }

        var now = timeProvider.GetUtcNow();
        var requestAccepted = await requestRepository.TryAcceptAtomicallyAsync(
            command.RequestId,
            command.ProviderId,
            now,
            ct);

        if (!requestAccepted)
        {
            await transaction.RollbackAsync(ct);
            return new AcceptAssistanceRequestResult(false, "Offer is no longer available.");
        }

        await eventPublisher.PublishAsync(
            new AssistanceRequestAcceptedEvent(command.RequestId, command.ProviderId, now),
            ct);

        await unitOfWork.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        return new AcceptAssistanceRequestResult(true, "Request accepted successfully.");
    }
}
