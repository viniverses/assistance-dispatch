using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.ValueObjects;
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
        AssistanceRequestStatus status,
        Guid? providerId = null,
        Money? finalPrice = null,
        CancellationToken ct = default)
    {
        var payload = new RequestStatusChangedMessage(
            requestId,
            status,
            providerId,
            finalPrice?.Amount,
            finalPrice?.Currency);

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

    public Task NotifyProviderLocationUpdatedAsync(
        Guid requestId,
        Guid providerId,
        double latitude,
        double longitude,
        DateTimeOffset updatedAt,
        CancellationToken ct = default)
    {
        var payload = new ProviderLocationUpdatedMessage(
            requestId,
            providerId,
            latitude,
            longitude,
            updatedAt);

        return hubContext.Clients
            .Groups([DispatchHub.RequestGroup(requestId), DispatchHub.OperatorsGroup])
            .ProviderLocationUpdated(payload);
    }
}
