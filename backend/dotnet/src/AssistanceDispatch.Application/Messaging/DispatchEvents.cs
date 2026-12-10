using AssistanceDispatch.Domain.Enums;

namespace AssistanceDispatch.Application.Messaging;

public sealed record AssistanceRequestCreatedEvent(
    Guid RequestId,
    ServiceType ServiceType,
    double OriginLatitude,
    double OriginLongitude,
    DateTimeOffset CreatedAt);

public sealed record DispatchRoundStartedEvent(
    Guid RequestId,
    int RoundNumber,
    decimal RadiusKilometers,
    ServiceType ServiceType,
    double OriginLatitude,
    double OriginLongitude,
    IReadOnlyCollection<Guid> ExcludedProviderIds);

public sealed record OfferSentEvent(
    Guid RequestId,
    Guid ProviderId,
    int RoundNumber,
    decimal RadiusKilometers,
    DateTimeOffset SentAt);

public sealed record OfferDeclinedEvent(
    Guid RequestId,
    Guid ProviderId,
    DateTimeOffset DeclinedAt);

public sealed record OfferExpiredEvent(
    Guid RequestId,
    int RoundNumber,
    DateTimeOffset ExpiredAt);

public sealed record AssistanceRequestAcceptedEvent(
    Guid RequestId,
    Guid ProviderId,
    DateTimeOffset AcceptedAt);

public sealed record NoProviderAvailableEvent(
    Guid RequestId,
    DateTimeOffset OccurredAt);

public sealed record ServiceStartedEvent(
    Guid RequestId,
    Guid ProviderId,
    DateTimeOffset StartedAt);

public sealed record ServiceCompletedEvent(
    Guid RequestId,
    Guid ProviderId,
    decimal FinalAmount,
    string Currency,
    DateTimeOffset CompletedAt);

public sealed record AssistanceRequestCancelledEvent(
    Guid RequestId,
    string? Reason,
    DateTimeOffset CancelledAt);

public sealed record DispatchRoundTimeoutEvent(
    Guid RequestId,
    int RoundNumber);

public sealed record ProviderArrivalTimeoutEvent(
    Guid RequestId,
    Guid ProviderId);

public sealed record ForceDispatchSearchEvent(
    Guid RequestId,
    ServiceType ServiceType,
    double OriginLatitude,
    double OriginLongitude,
    DateTimeOffset RequestedAt,
    Guid? ExcludedProviderId = null);
