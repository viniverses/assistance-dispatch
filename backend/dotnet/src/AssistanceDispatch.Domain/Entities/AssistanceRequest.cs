using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Domain.Entities;

public sealed class AssistanceRequest
{
    public Guid Id { get; private set; }
    public Guid InsuredId { get; private set; }
    public ServiceType ServiceType { get; private set; }
    public AssistanceRequestStatus Status { get; private set; }
    public Location Origin { get; private set; }
    public string? OriginAddress { get; private set; }
    public Location? Destination { get; private set; }
    public string? DestinationAddress { get; private set; }
    public VehicleInfo? Vehicle { get; private set; }
    public Money EstimatedPrice { get; private set; }
    public Money? FinalPrice { get; private set; }
    public Guid? AcceptedProviderId { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? AcceptedAt { get; private set; }
    public DateTimeOffset? StartedAt { get; private set; }
    public DateTimeOffset? CompletedAt { get; private set; }
    public DateTimeOffset? CancelledAt { get; private set; }
    public string? CancellationReason { get; private set; }

    // Required by EF Core for materialization
    private AssistanceRequest()
    {
    }

    public static AssistanceRequest Create(
        Guid insuredId,
        ServiceType serviceType,
        Location origin,
        Location? destination,
        VehicleInfo? vehicle,
        Money estimatedPrice,
        DateTimeOffset createdAt,
        string? originAddress = null,
        string? destinationAddress = null)
    {
        if (insuredId == Guid.Empty)
        {
            throw new DomainException("Insured ID is required.");
        }

        if (!Enum.IsDefined(serviceType))
        {
            throw new DomainException("Invalid service type.");
        }

        if (serviceType == ServiceType.Taxi && destination is null)
        {
            throw new DomainException("Destination is required for taxi requests.");
        }

        if (serviceType is ServiceType.TowTruck or ServiceType.Flatbed && vehicle is null)
        {
            throw new DomainException("Vehicle information is required for tow truck and flatbed requests.");
        }

        return new AssistanceRequest
        {
            Id = Guid.CreateVersion7(),
            InsuredId = insuredId,
            ServiceType = serviceType,
            Status = AssistanceRequestStatus.Created,
            Origin = origin,
            OriginAddress = string.IsNullOrWhiteSpace(originAddress) ? null : originAddress.Trim(),
            Destination = destination,
            DestinationAddress = string.IsNullOrWhiteSpace(destinationAddress) ? null : destinationAddress.Trim(),
            Vehicle = vehicle,
            EstimatedPrice = estimatedPrice,
            CreatedAt = createdAt
        };
    }

    public void Confirm()
    {
        EnsureStatus(AssistanceRequestStatus.Created, nameof(Confirm));
        Status = AssistanceRequestStatus.Searching;
    }

    public void Accept(Guid providerId, DateTimeOffset acceptedAt)
    {
        if (providerId == Guid.Empty)
        {
            throw new DomainException("Provider ID is required.");
        }

        EnsureStatus(AssistanceRequestStatus.Searching, nameof(Accept));

        Status = AssistanceRequestStatus.Accepted;
        AcceptedProviderId = providerId;
        AcceptedAt = acceptedAt;
    }

    public void MarkNoProviderFound()
    {
        EnsureStatus(AssistanceRequestStatus.Searching, nameof(MarkNoProviderFound));
        Status = AssistanceRequestStatus.NoProviderFound;
    }

    public void StartService(Guid providerId, DateTimeOffset startedAt)
    {
        EnsureStatus(AssistanceRequestStatus.Accepted, nameof(StartService));
        EnsureAssignedProvider(providerId);

        Status = AssistanceRequestStatus.InProgress;
        StartedAt = startedAt;
    }

    public void Complete(Guid providerId, Money finalPrice, DateTimeOffset completedAt)
    {
        EnsureStatus(AssistanceRequestStatus.InProgress, nameof(Complete));
        EnsureAssignedProvider(providerId);

        Status = AssistanceRequestStatus.Completed;
        FinalPrice = finalPrice;
        CompletedAt = completedAt;
    }

    public void ReopenSearch()
    {
        if (Status is not (AssistanceRequestStatus.Accepted or AssistanceRequestStatus.NoProviderFound))
        {
            throw new DomainException(
                $"Cannot perform {nameof(ReopenSearch)} when request status is {Status}.");
        }

        Status = AssistanceRequestStatus.Searching;
        AcceptedProviderId = null;
        AcceptedAt = null;
    }

    public void Cancel(DateTimeOffset cancelledAt, string? reason = null)
    {
        if (Status is not (AssistanceRequestStatus.Searching or AssistanceRequestStatus.Accepted))
        {
            throw new DomainException(
                $"Cannot perform {nameof(Cancel)} when request status is {Status}.");
        }

        Status = AssistanceRequestStatus.Cancelled;
        CancelledAt = cancelledAt;
        CancellationReason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim();
    }

    private void EnsureStatus(AssistanceRequestStatus expected, string action)
    {
        if (Status != expected)
        {
            throw new DomainException(
                $"Cannot perform {action} when request status is {Status}. Expected status: {expected}.");
        }
    }

    private void EnsureAssignedProvider(Guid providerId)
    {
        if (AcceptedProviderId != providerId)
        {
            throw new DomainException("Only the assigned provider can perform this action.");
        }
    }
}
