using AssistanceDispatch.Application.Interfaces;
using Microsoft.AspNetCore.SignalR;

namespace AssistanceDispatch.Api.Hubs;

internal sealed class SignalRDispatchNotifier(IHubContext<DispatchHub> hubContext) : IDispatchNotifier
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
            .SendAsync(
                "OfferReceived",
                new { requestId, providerId, roundNumber, radiusKilometers },
                ct);
    }

    public Task NotifyRequestStatusChangedAsync(
        Guid requestId,
        string status,
        Guid? providerId = null,
        decimal? finalAmount = null,
        string? currency = null,
        CancellationToken ct = default)
    {
        var payload = new { requestId, status, providerId, finalAmount, currency };

        return Task.WhenAll(
            hubContext.Clients
                .Group(DispatchHub.RequestGroup(requestId))
                .SendAsync("RequestStatusChanged", payload, ct),
            hubContext.Clients
                .Group(DispatchHub.OperatorsGroup)
                .SendAsync("RequestStatusChanged", payload, ct));
    }

    public Task NotifyOperatorNoProviderFoundAsync(
        Guid requestId,
        DateTimeOffset occurredAt,
        CancellationToken ct = default)
    {
        return hubContext.Clients
            .Group(DispatchHub.OperatorsGroup)
            .SendAsync(
                "NoProviderFoundAlert",
                new { requestId, occurredAt },
                ct);
    }
}
