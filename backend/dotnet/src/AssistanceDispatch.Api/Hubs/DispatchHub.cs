using Microsoft.AspNetCore.SignalR;

namespace AssistanceDispatch.Api.Hubs;

public sealed class DispatchHub : Hub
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
