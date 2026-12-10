using AssistanceDispatch.Domain.Enums;
using MassTransit;

namespace AssistanceDispatch.Infrastructure.Messaging.Saga;

public sealed class DispatchState : SagaStateMachineInstance
{
    public Guid CorrelationId { get; set; }
    public string CurrentState { get; set; } = string.Empty;
    public ServiceType ServiceType { get; set; }
    public double OriginLatitude { get; set; }
    public double OriginLongitude { get; set; }
    public int CurrentRound { get; set; }
    public Guid? AcceptedProviderId { get; set; }
    public Guid? RoundTimeoutTokenId { get; set; }
    public Guid? ArrivalTimeoutTokenId { get; set; }
    public List<Guid> NotifiedProviderIds { get; set; } = [];
    public uint Version { get; set; }
}
