using AssistanceDispatch.Application.Messaging;
using MassTransit;

namespace AssistanceDispatch.Infrastructure.Messaging.Saga;

internal sealed class DispatchStateSagaDefinition : SagaDefinition<DispatchState>
{
    protected override void ConfigureSaga(
        IReceiveEndpointConfigurator endpointConfigurator,
        ISagaConfigurator<DispatchState> sagaConfigurator,
        IRegistrationContext context)
    {
        var partition = endpointConfigurator.CreatePartitioner(16);

        sagaConfigurator.Message<AssistanceRequestCreatedEvent>(x => x.UsePartitioner(partition, m => m.Message.RequestId));
        sagaConfigurator.Message<OfferSentEvent>(x => x.UsePartitioner(partition, m => m.Message.RequestId));
        sagaConfigurator.Message<OfferDeclinedEvent>(x => x.UsePartitioner(partition, m => m.Message.RequestId));
        sagaConfigurator.Message<DispatchRoundTimeoutEvent>(x => x.UsePartitioner(partition, m => m.Message.RequestId));
        sagaConfigurator.Message<AssistanceRequestAcceptedEvent>(x => x.UsePartitioner(partition, m => m.Message.RequestId));
        sagaConfigurator.Message<ServiceStartedEvent>(x => x.UsePartitioner(partition, m => m.Message.RequestId));
        sagaConfigurator.Message<AssistanceRequestCancelledEvent>(x => x.UsePartitioner(partition, m => m.Message.RequestId));
        sagaConfigurator.Message<ForceDispatchSearchEvent>(x => x.UsePartitioner(partition, m => m.Message.RequestId));
        sagaConfigurator.Message<ProviderArrivalTimeoutEvent>(x => x.UsePartitioner(partition, m => m.Message.RequestId));
    }
}
