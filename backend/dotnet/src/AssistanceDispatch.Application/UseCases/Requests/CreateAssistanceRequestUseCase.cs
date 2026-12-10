using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Application.Services;
using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Exceptions;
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
    PriceEstimationService priceEstimationService,
    IAssistanceRequestRepository requestRepository,
    IEventPublisher eventPublisher,
    IUnitOfWork unitOfWork,
    TimeProvider timeProvider)
{
    public async Task<CreateAssistanceRequestResult> ExecuteAsync(
        CreateAssistanceRequestCommand command,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(command);

        if (command.InsuredId == Guid.Empty)
        {
            throw new DomainException("Insured ID is required.");
        }

        if (!Enum.IsDefined(command.ServiceType))
        {
            throw new DomainException("Invalid service type.");
        }

        var origin = Location.Create(command.OriginLatitude, command.OriginLongitude);
        var destination = PriceEstimationService.ParseOptionalDestination(
            command.DestinationLatitude,
            command.DestinationLongitude);

        if (command.ServiceType == ServiceType.Taxi && destination is null)
        {
            throw new DomainException("Destination is required for taxi requests.");
        }

        VehicleInfo? vehicle = !string.IsNullOrWhiteSpace(command.VehiclePlate) ||
                               !string.IsNullOrWhiteSpace(command.VehicleModel) ||
                               !string.IsNullOrWhiteSpace(command.VehicleColor)
            ? VehicleInfo.Create(command.VehiclePlate ?? string.Empty, command.VehicleModel ?? string.Empty, command.VehicleColor)
            : null;

        if (command.ServiceType is ServiceType.TowTruck or ServiceType.Flatbed && vehicle is null)
        {
            throw new DomainException("Vehicle information is required for tow truck and flatbed requests.");
        }

        var estimation = await priceEstimationService.EstimateAsync(command.ServiceType, origin, destination, ct);
        var now = timeProvider.GetUtcNow();

        var request = AssistanceRequest.Create(
            command.InsuredId,
            command.ServiceType,
            origin,
            destination,
            vehicle,
            estimation.EstimatedPrice,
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
