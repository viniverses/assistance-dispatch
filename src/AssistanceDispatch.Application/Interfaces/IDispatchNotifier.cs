namespace AssistanceDispatch.Application.Interfaces;

public interface IDispatchNotifier
{
    Task NotifyOfferSentAsync(Guid requestId, Guid providerId, int roundNumber, decimal radiusKilometers, CancellationToken ct = default);
    Task NotifyRequestStatusChangedAsync(Guid requestId, string status, Guid? providerId = null, decimal? finalAmount = null, string? currency = null, CancellationToken ct = default);
    Task NotifyOperatorNoProviderFoundAsync(Guid requestId, DateTimeOffset occurredAt, CancellationToken ct = default);
}
