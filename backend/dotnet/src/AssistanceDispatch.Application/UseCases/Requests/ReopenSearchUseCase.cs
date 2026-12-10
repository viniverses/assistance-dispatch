using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Application.UseCases.Requests;

public sealed record ReopenSearchCommand(Guid RequestId);

public sealed class ReopenSearchUseCase(
    IAssistanceRequestRepository requestRepository,
    IProviderRepository providerRepository,
    IEventPublisher eventPublisher,
    IUnitOfWork unitOfWork,
    TimeProvider timeProvider)
{
    public async Task ExecuteAsync(ReopenSearchCommand command, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(command);

        var request = await requestRepository.GetByIdAsync(command.RequestId, ct)
            ?? throw new NotFoundException($"Assistance request {command.RequestId} was not found.");

        var assignedProviderId = request.AcceptedProviderId;

        request.ReopenSearch();

        if (assignedProviderId.HasValue)
        {
            var provider = await providerRepository.GetByIdAsync(assignedProviderId.Value, ct);
            provider?.ReleaseRequest(request.Id);
        }

        await eventPublisher.PublishAsync(
            new ForceDispatchSearchEvent(
                request.Id,
                request.ServiceType,
                request.Origin.Latitude,
                request.Origin.Longitude,
                timeProvider.GetUtcNow()),
            ct);

        await unitOfWork.SaveChangesAsync(ct);
    }
}
