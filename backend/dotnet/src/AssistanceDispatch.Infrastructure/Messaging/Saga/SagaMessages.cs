using AssistanceDispatch.Domain.Enums;

namespace AssistanceDispatch.Infrastructure.Messaging.Saga;

public sealed record DispatchRoundStartedEvent(
    Guid RequestId,
    int RoundNumber,
    decimal RadiusKilometers,
    ServiceType ServiceType,
    double OriginLatitude,
    double OriginLongitude,
    IReadOnlyCollection<Guid> ExcludedProviderIds);

public sealed record OfferExpiredEvent(
    Guid RequestId,
    int RoundNumber,
    DateTimeOffset ExpiredAt);

public sealed record DispatchRoundTimeoutEvent(
    Guid RequestId,
    int RoundNumber);

public sealed record ProviderArrivalTimeoutEvent(
    Guid RequestId,
    Guid ProviderId);
