using AssistanceDispatch.Domain.Enums;

namespace AssistanceDispatch.Application.Messaging;

public sealed record AssistanceRequestCreatedEvent(
    Guid RequestId,
    ServiceType ServiceType,
    double OriginLatitude,
    double OriginLongitude,
    DateTimeOffset CreatedAt);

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

public sealed record ForceDispatchSearchEvent(
    Guid RequestId,
    ServiceType ServiceType,
    double OriginLatitude,
    double OriginLongitude,
    DateTimeOffset RequestedAt,
    Guid? ExcludedProviderId = null);
