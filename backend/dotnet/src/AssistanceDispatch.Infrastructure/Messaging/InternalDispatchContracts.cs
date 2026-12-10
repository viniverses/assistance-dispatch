using AssistanceDispatch.Domain.Enums;

namespace AssistanceDispatch.Infrastructure.Messaging;

public static class InternalDispatchConstants
{
    public const string WorkerTokenHeader = "X-Dispatch-Worker-Token";
    public const string BaseRoute = "/internal/dispatch";
    public const string OfferPath = "internal/dispatch/offer";
    public const string StatusPath = "internal/dispatch/status";
    public const string NoProviderPath = "internal/dispatch/no-provider";
}

public sealed record InternalOfferNotice(
    Guid RequestId,
    Guid ProviderId,
    int RoundNumber,
    decimal RadiusKilometers);

public sealed record InternalStatusNotice(
    Guid RequestId,
    AssistanceRequestStatus Status,
    Guid? ProviderId,
    decimal? FinalAmount,
    string? Currency);

public sealed record InternalNoProviderNotice(
    Guid RequestId,
    DateTimeOffset OccurredAt);
