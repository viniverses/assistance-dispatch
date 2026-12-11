using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Application.UseCases.Requests;

public sealed record AcceptAssistanceRequestCommand(
    Guid RequestId,
    Guid ProviderId,
    int? EstimatedArrivalMinutes = null);

public sealed record AcceptAssistanceRequestResult(bool Accepted, string Message);

public sealed class AcceptAssistanceRequestUseCase(
    IAssistanceRequestRepository requestRepository,
    IProviderRepository providerRepository,
    IUnitOfWork unitOfWork,
    TimeProvider timeProvider)
{
    public async Task<AcceptAssistanceRequestResult> ExecuteAsync(
        AcceptAssistanceRequestCommand command,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(command);

        if (command.RequestId == Guid.Empty)
        {
            throw new DomainException("Request ID is required.");
        }

        if (command.ProviderId == Guid.Empty)
        {
            throw new DomainException("Provider ID is required.");
        }

        AssistanceRequest.ValidateEstimatedArrivalMinutes(command.EstimatedArrivalMinutes);

        var existingRequest = await requestRepository.GetByIdAsync(command.RequestId, ct)
            ?? throw new NotFoundException($"Assistance request {command.RequestId} was not found.");

        return await unitOfWork.ExecuteInTransactionAsync(async (transaction, token) =>
        {
            var now = timeProvider.GetUtcNow();

            // Lock assistance_requests before providers to match Cancel/Complete/ReopenSearch lock order.
            var requestAccepted = await requestRepository.TryAcceptAtomicallyAsync(
                command.RequestId,
                command.ProviderId,
                now,
                command.EstimatedArrivalMinutes,
                token);

            if (!requestAccepted)
            {
                await transaction.RollbackAsync(CancellationToken.None);
                return new AcceptAssistanceRequestResult(false, "Offer is no longer available.");
            }

            var providerAssigned = await providerRepository.TryAssignRequestAtomicallyAsync(
                command.ProviderId,
                command.RequestId,
                existingRequest.ServiceType,
                token);

            if (!providerAssigned)
            {
                await transaction.RollbackAsync(CancellationToken.None);

                var provider = await providerRepository.GetByIdAsync(command.ProviderId, token)
                    ?? throw new NotFoundException($"Provider {command.ProviderId} was not found.");

                if (!provider.IsAvailable)
                {
                    throw new DomainException("Provider must be available to accept a request.");
                }

                if (!provider.SupportedServices.Contains(existingRequest.ServiceType))
                {
                    throw new DomainException($"Provider does not support service type {existingRequest.ServiceType}.");
                }

                throw new ConflictException("Provider already has an active request.");
            }

            await unitOfWork.PublishAndSaveAsync(
                new AssistanceRequestAcceptedEvent(command.RequestId, command.ProviderId, now),
                token);
            await transaction.CommitAsync(token);

            return new AcceptAssistanceRequestResult(true, "Request accepted successfully.");
        }, ct);
    }
}
