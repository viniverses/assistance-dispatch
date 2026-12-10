using AssistanceDispatch.Application.Interfaces;
using Microsoft.AspNetCore.SignalR;

namespace AssistanceDispatch.Api.Hubs;

internal sealed class SignalRDispatchNotifier(IHubContext<DispatchHub, IDispatchClient> hubContext) : IDispatchNotifier
{
    public Task NotifyOfferSentAsync(
        Guid requestId,
        Guid providerId,
        int roundNumber,
        decimal radiusKilometers,
        CancellationToken ct = default)
    {
        return hubContext.Clients
            .Group(DispatchHub.ProviderGroup(providerId))
            .OfferReceived(new OfferReceivedMessage(requestId, providerId, roundNumber, radiusKilometers));
    }

    public Task NotifyRequestStatusChangedAsync(
        Guid requestId,
        string status,
        Guid? providerId = null,
        decimal? finalAmount = null,
        string? currency = null,
        CancellationToken ct = default)
    {
        var payload = new RequestStatusChangedMessage(requestId, status, providerId, finalAmount, currency);

        // Clients.Groups automatically deduplicates connections that belong to both groups.
        return hubContext.Clients
            .Groups([DispatchHub.RequestGroup(requestId), DispatchHub.OperatorsGroup])
            .RequestStatusChanged(payload);
    }

    public Task NotifyOperatorNoProviderFoundAsync(
        Guid requestId,
        DateTimeOffset occurredAt,
        CancellationToken ct = default)
    {
        return hubContext.Clients
            .Group(DispatchHub.OperatorsGroup)
            .NoProviderFoundAlert(new NoProviderFoundAlertMessage(requestId, occurredAt));
    }
}
