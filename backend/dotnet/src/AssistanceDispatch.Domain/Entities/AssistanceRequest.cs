using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Domain.Entities;

public sealed class AssistanceRequest
{
    public const int MaxAddressLength = 300;
    public const int MaxCancellationReasonLength = 500;
    public const int MinEstimatedArrivalMinutes = 1;
    public const int MaxEstimatedArrivalMinutes = 180;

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
    public int? EstimatedArrivalMinutes { get; private set; }
    public DateTimeOffset? EstimatedArrivalAt =>
        AcceptedAt.HasValue && EstimatedArrivalMinutes.HasValue
            ? AcceptedAt.Value.AddMinutes(EstimatedArrivalMinutes.Value)
            : null;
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

        if (!estimatedPrice.IsInitialized)
        {
            throw new DomainException("Estimated price must have a valid 3-letter ISO currency code.");
        }

        var normalizedOriginAddress = NormalizeOptionalText(originAddress, MaxAddressLength, "Origin address");
        var normalizedDestinationAddress = destination is null
            ? null
            : NormalizeOptionalText(destinationAddress, MaxAddressLength, "Destination address");

        return new AssistanceRequest
        {
            Id = Guid.CreateVersion7(),
            InsuredId = insuredId,
            ServiceType = serviceType,
            Status = AssistanceRequestStatus.Created,
            Origin = origin,
            OriginAddress = normalizedOriginAddress,
            Destination = destination,
            DestinationAddress = normalizedDestinationAddress,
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

    public static void ValidateEstimatedArrivalMinutes(int? estimatedArrivalMinutes)
    {
        if (estimatedArrivalMinutes is < MinEstimatedArrivalMinutes or > MaxEstimatedArrivalMinutes)
        {
            throw new DomainException(
                $"Estimated arrival minutes must be between {MinEstimatedArrivalMinutes} and {MaxEstimatedArrivalMinutes}.");
        }
    }

    public void Accept(Guid providerId, DateTimeOffset acceptedAt, int? estimatedArrivalMinutes = null)
    {
        if (providerId == Guid.Empty)
        {
            throw new DomainException("Provider ID is required.");
        }

        ValidateEstimatedArrivalMinutes(estimatedArrivalMinutes);
        EnsureStatus(AssistanceRequestStatus.Searching, nameof(Accept));

        if (acceptedAt < CreatedAt)
        {
            throw new DomainException("Accepted timestamp cannot be earlier than request creation.");
        }

        Status = AssistanceRequestStatus.Accepted;
        AcceptedProviderId = providerId;
        AcceptedAt = acceptedAt;
        EstimatedArrivalMinutes = estimatedArrivalMinutes;
    }

    public void EnsureCanDeclineOffer()
    {
        EnsureStatus(AssistanceRequestStatus.Searching, "DeclineOffer");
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

        if (AcceptedAt.HasValue && startedAt < AcceptedAt.Value)
        {
            throw new DomainException("Started timestamp cannot be earlier than request acceptance.");
        }

        Status = AssistanceRequestStatus.InProgress;
        StartedAt = startedAt;
    }

    public void EnsureCanComplete(Guid providerId)
    {
        EnsureStatus(AssistanceRequestStatus.InProgress, nameof(Complete));
        EnsureAssignedProvider(providerId);
    }

    public void Complete(Guid providerId, Money finalPrice, DateTimeOffset completedAt)
    {
        EnsureCanComplete(providerId);

        if (!finalPrice.IsInitialized)
        {
            throw new DomainException("Final price must have a valid 3-letter ISO currency code.");
        }

        if (!string.Equals(finalPrice.Currency, EstimatedPrice.Currency, StringComparison.Ordinal))
        {
            throw new DomainException(
                $"Final price currency ({finalPrice.Currency}) must match estimated price currency ({EstimatedPrice.Currency}).");
        }

        if (StartedAt.HasValue && completedAt < StartedAt.Value)
        {
            throw new DomainException("Completed timestamp cannot be earlier than service start.");
        }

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
        EstimatedArrivalMinutes = null;
    }

    public void Cancel(DateTimeOffset cancelledAt, string? reason = null)
    {
        if (Status is not (AssistanceRequestStatus.Searching or AssistanceRequestStatus.Accepted or AssistanceRequestStatus.NoProviderFound))
        {
            throw new DomainException(
                $"Cannot perform {nameof(Cancel)} when request status is {Status}.");
        }

        if (cancelledAt < CreatedAt)
        {
            throw new DomainException("Cancelled timestamp cannot be earlier than request creation.");
        }

        Status = AssistanceRequestStatus.Cancelled;
        CancelledAt = cancelledAt;
        CancellationReason = NormalizeOptionalText(reason, MaxCancellationReasonLength, "Cancellation reason");
    }

    private static string? NormalizeOptionalText(string? value, int maxLength, string fieldName)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        var trimmed = value.Trim();
        if (trimmed.Length > maxLength)
        {
            throw new DomainException($"{fieldName} cannot exceed {maxLength} characters.");
        }

        return trimmed;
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
            throw new ForbiddenException("Only the assigned provider can perform this action.");
        }
    }
}
