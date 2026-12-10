using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.Pricing;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Application.UseCases.Requests;

public sealed record CompleteServiceCommand(
    Guid RequestId,
    Guid ProviderId,
    decimal ActualDistanceKilometers);

public sealed record CompleteServiceResult(
    Guid RequestId,
    decimal FinalAmount,
    string Currency);

public sealed class CompleteServiceUseCase(
    IAssistanceRequestRepository requestRepository,
    IProviderRepository providerRepository,
    IServiceTariffProvider tariffProvider,
    IEventPublisher eventPublisher,
    IUnitOfWork unitOfWork,
    TimeProvider timeProvider)
{
    public async Task<CompleteServiceResult> ExecuteAsync(
        CompleteServiceCommand command,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(command);

        var request = await requestRepository.GetByIdAsync(command.RequestId, ct)
            ?? throw new NotFoundException($"Assistance request {command.RequestId} was not found.");

        request.EnsureCanComplete(command.ProviderId);

        var actualDistance = Distance.FromKilometers(command.ActualDistanceKilometers);

        var tariff = await tariffProvider.GetByServiceTypeAsync(request.ServiceType, ct)
            ?? throw new DomainException($"No tariff configured for service type {request.ServiceType}.");

        var finalPrice = PricingCalculator.Calculate(tariff, actualDistance);
        var now = timeProvider.GetUtcNow();

        request.Complete(command.ProviderId, finalPrice, now);

        var provider = await providerRepository.GetByIdAsync(command.ProviderId, ct);
        provider?.ReleaseRequest(request.Id);

        await eventPublisher.PublishAsync(
            new ServiceCompletedEvent(
                request.Id,
                command.ProviderId,
                finalPrice.Amount,
                finalPrice.Currency,
                now),
            ct);

        await unitOfWork.SaveChangesAsync(ct);

        return new CompleteServiceResult(request.Id, finalPrice.Amount, finalPrice.Currency);
    }
}
