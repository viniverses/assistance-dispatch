using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Application.UseCases.Requests;

public sealed record DeclineOfferCommand(Guid RequestId, Guid ProviderId);

public sealed class DeclineOfferUseCase(
    IAssistanceRequestRepository requestRepository,
    IProviderRepository providerRepository,
    IEventPublisher eventPublisher,
    IUnitOfWork unitOfWork,
    TimeProvider timeProvider)
{
    public async Task ExecuteAsync(DeclineOfferCommand command, CancellationToken ct = default)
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

        var request = await requestRepository.GetByIdAsync(command.RequestId, ct)
            ?? throw new NotFoundException($"Assistance request {command.RequestId} was not found.");

        _ = await providerRepository.GetByIdAsync(command.ProviderId, ct)
            ?? throw new NotFoundException($"Provider {command.ProviderId} was not found.");

        request.EnsureCanDeclineOffer();

        await eventPublisher.PublishAsync(
            new OfferDeclinedEvent(command.RequestId, command.ProviderId, timeProvider.GetUtcNow()),
            ct);

        await unitOfWork.SaveChangesAsync(ct);
    }
}
