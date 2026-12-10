using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Application.UseCases.Requests;

public sealed record CancelAssistanceRequestCommand(Guid RequestId, string? Reason);

public sealed class CancelAssistanceRequestUseCase(
    IAssistanceRequestRepository requestRepository,
    IProviderRepository providerRepository,
    IEventPublisher eventPublisher,
    IUnitOfWork unitOfWork,
    TimeProvider timeProvider)
{
    public async Task ExecuteAsync(CancelAssistanceRequestCommand command, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(command);

        var request = await requestRepository.GetByIdAsync(command.RequestId, ct)
            ?? throw new NotFoundException($"Assistance request {command.RequestId} was not found.");

        var assignedProviderId = request.AcceptedProviderId;
        var now = timeProvider.GetUtcNow();

        request.Cancel(now, command.Reason);

        if (assignedProviderId.HasValue)
        {
            var provider = await providerRepository.GetByIdAsync(assignedProviderId.Value, ct);
            provider?.ReleaseRequest(request.Id);
        }

        await eventPublisher.PublishAsync(
            new AssistanceRequestCancelledEvent(request.Id, request.CancellationReason, now),
            ct);

        await unitOfWork.SaveChangesAsync(ct);
    }
}
