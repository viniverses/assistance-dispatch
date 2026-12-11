using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Application.Interfaces;

public interface IDispatchNotifier
{
    Task NotifyOfferSentAsync(
        Guid requestId,
        Guid providerId,
        int roundNumber,
        decimal radiusKilometers,
        CancellationToken ct = default);

    Task NotifyRequestStatusChangedAsync(
        Guid requestId,
        AssistanceRequestStatus status,
        Guid? providerId = null,
        Money? finalPrice = null,
        CancellationToken ct = default);

    Task NotifyOperatorNoProviderFoundAsync(
        Guid requestId,
        DateTimeOffset occurredAt,
        CancellationToken ct = default);

    Task NotifyProviderLocationUpdatedAsync(
        Guid requestId,
        Guid providerId,
        double latitude,
        double longitude,
        DateTimeOffset updatedAt,
        CancellationToken ct = default) => Task.CompletedTask;
}
