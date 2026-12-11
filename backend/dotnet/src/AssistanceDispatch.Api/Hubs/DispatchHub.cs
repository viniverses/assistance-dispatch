using AssistanceDispatch.Domain.Enums;
using Microsoft.AspNetCore.SignalR;

namespace AssistanceDispatch.Api.Hubs;

public sealed record OfferReceivedMessage(
    Guid RequestId,
    Guid ProviderId,
    int RoundNumber,
    decimal RadiusKilometers);

public sealed record RequestStatusChangedMessage(
    Guid RequestId,
    AssistanceRequestStatus Status,
    Guid? ProviderId,
    decimal? FinalAmount,
    string? Currency);

public sealed record NoProviderFoundAlertMessage(
    Guid RequestId,
    DateTimeOffset OccurredAt);

public sealed record ProviderLocationUpdatedMessage(
    Guid RequestId,
    Guid ProviderId,
    double Latitude,
    double Longitude,
    DateTimeOffset UpdatedAt);

public interface IDispatchClient
{
    Task OfferReceived(OfferReceivedMessage payload);
    Task RequestStatusChanged(RequestStatusChangedMessage payload);
    Task NoProviderFoundAlert(NoProviderFoundAlertMessage payload);
    Task ProviderLocationUpdated(ProviderLocationUpdatedMessage payload);
}

public sealed class DispatchHub : Hub<IDispatchClient>
{
    public const string OperatorsGroup = "operators";

    public static string RequestGroup(Guid requestId) => $"request:{requestId}";
    public static string ProviderGroup(Guid providerId) => $"provider:{providerId}";

    public Task JoinRequestGroup(Guid requestId) =>
        Groups.AddToGroupAsync(Context.ConnectionId, RequestGroup(requestId));

    public Task LeaveRequestGroup(Guid requestId) =>
        Groups.RemoveFromGroupAsync(Context.ConnectionId, RequestGroup(requestId));

    public Task JoinProviderGroup(Guid providerId) =>
        Groups.AddToGroupAsync(Context.ConnectionId, ProviderGroup(providerId));

    public Task LeaveProviderGroup(Guid providerId) =>
        Groups.RemoveFromGroupAsync(Context.ConnectionId, ProviderGroup(providerId));

    public Task JoinOperatorGroup() =>
        Groups.AddToGroupAsync(Context.ConnectionId, OperatorsGroup);

    public Task LeaveOperatorGroup() =>
        Groups.RemoveFromGroupAsync(Context.ConnectionId, OperatorsGroup);
}
