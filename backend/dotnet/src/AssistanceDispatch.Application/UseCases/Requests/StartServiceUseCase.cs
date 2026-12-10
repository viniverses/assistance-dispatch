using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Application.UseCases.Requests;

public sealed record StartServiceCommand(Guid RequestId, Guid ProviderId);

public sealed class StartServiceUseCase(
    IAssistanceRequestRepository requestRepository,
    IEventPublisher eventPublisher,
    IUnitOfWork unitOfWork,
    TimeProvider timeProvider)
{
    public async Task ExecuteAsync(StartServiceCommand command, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(command);

        var request = await requestRepository.GetByIdAsync(command.RequestId, ct)
            ?? throw new NotFoundException($"Assistance request {command.RequestId} was not found.");

        var now = timeProvider.GetUtcNow();
        request.StartService(command.ProviderId, now);

        await eventPublisher.PublishAsync(
            new ServiceStartedEvent(request.Id, command.ProviderId, now),
            ct);

        await unitOfWork.SaveChangesAsync(ct);
    }
}
