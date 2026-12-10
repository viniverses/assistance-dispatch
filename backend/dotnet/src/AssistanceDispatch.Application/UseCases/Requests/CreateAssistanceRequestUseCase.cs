using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Application.UseCases.Pricing;
using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Application.UseCases.Requests;

public sealed record CreateAssistanceRequestCommand(
    Guid InsuredId,
    ServiceType ServiceType,
    double OriginLatitude,
    double OriginLongitude,
    double? DestinationLatitude,
    double? DestinationLongitude,
    string? VehiclePlate,
    string? VehicleModel,
    string? VehicleColor,
    string? OriginAddress = null,
    string? DestinationAddress = null);

public sealed record CreateAssistanceRequestResult(
    Guid RequestId,
    AssistanceRequestStatus Status,
    decimal EstimatedAmount,
    string Currency);

public sealed class CreateAssistanceRequestUseCase(
    EstimatePriceUseCase estimatePriceUseCase,
    IAssistanceRequestRepository requestRepository,
    IEventPublisher eventPublisher,
    IUnitOfWork unitOfWork,
    TimeProvider timeProvider)
{
    public async Task<CreateAssistanceRequestResult> ExecuteAsync(
        CreateAssistanceRequestCommand command,
        CancellationToken ct = default)
    {
        var estimate = await estimatePriceUseCase.ExecuteAsync(
            new EstimatePriceQuery(
                command.ServiceType,
                command.OriginLatitude,
                command.OriginLongitude,
                command.DestinationLatitude,
                command.DestinationLongitude),
            ct);

        var origin = Location.Create(command.OriginLatitude, command.OriginLongitude);

        Location? destination = command.DestinationLatitude.HasValue && command.DestinationLongitude.HasValue
            ? Location.Create(command.DestinationLatitude.Value, command.DestinationLongitude.Value)
            : null;

        VehicleInfo? vehicle = !string.IsNullOrWhiteSpace(command.VehiclePlate) || !string.IsNullOrWhiteSpace(command.VehicleModel)
            ? VehicleInfo.Create(command.VehiclePlate ?? string.Empty, command.VehicleModel ?? string.Empty, command.VehicleColor)
            : null;

        var estimatedPrice = Money.From(estimate.EstimatedAmount, estimate.Currency);
        var now = timeProvider.GetUtcNow();

        var request = AssistanceRequest.Create(
            command.InsuredId,
            command.ServiceType,
            origin,
            destination,
            vehicle,
            estimatedPrice,
            now,
            command.OriginAddress,
            command.DestinationAddress);

        request.Confirm();

        await requestRepository.AddAsync(request, ct);
        await eventPublisher.PublishAsync(
            new AssistanceRequestCreatedEvent(
                request.Id,
                request.ServiceType,
                request.Origin.Latitude,
                request.Origin.Longitude,
                now),
            ct);

        await unitOfWork.SaveChangesAsync(ct);

        return new CreateAssistanceRequestResult(
            request.Id,
            request.Status,
            request.EstimatedPrice.Amount,
            request.EstimatedPrice.Currency);
    }
}
