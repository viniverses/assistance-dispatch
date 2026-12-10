using AssistanceDispatch.Application.Interfaces;
using MassTransit;

namespace AssistanceDispatch.Infrastructure.Messaging;

internal sealed class MassTransitEventPublisher(IPublishEndpoint publishEndpoint) : IEventPublisher
{
    public Task PublishAsync<TEvent>(TEvent @event, CancellationToken ct = default) where TEvent : class
    {
        return publishEndpoint.Publish(@event, ct);
    }
}
