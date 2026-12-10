using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Application.UseCases.Requests;

public sealed record CancelAssistanceRequestCommand(Guid RequestId, string? Reason);

public sealed class CancelAssistanceRequestUseCase(
    IAssistanceRequestRepository requestRepository,
    IProviderRepository providerRepository,
    IUnitOfWork unitOfWork,
    TimeProvider timeProvider)
{
    public async Task ExecuteAsync(CancelAssistanceRequestCommand command, CancellationToken ct = default)
    {
        var request = await requestRepository.GetByIdAsync(command.RequestId, ct)
            ?? throw new DomainException($"Assistance request {command.RequestId} was not found.");

        var assignedProviderId = request.AcceptedProviderId;

        request.Cancel(timeProvider.GetUtcNow(), command.Reason);

        if (assignedProviderId.HasValue)
        {
            var provider = await providerRepository.GetByIdAsync(assignedProviderId.Value, ct);
            provider?.ReleaseRequest();
        }

        await unitOfWork.SaveChangesAsync(ct);
    }
}
