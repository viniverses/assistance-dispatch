using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.Enums;
using MassTransit;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace ProviderSimulator;

internal sealed class SimulatedRequestFallbackConsumer(
    SimulatedProviderRegistry providers,
    IHttpClientFactory httpClientFactory,
    IHostApplicationLifetime lifetime,
    ILogger<SimulatedRequestFallbackConsumer> logger) :
    IConsumer<AssistanceRequestCreatedEvent>,
    IConsumer<ForceDispatchSearchEvent>
{
    public async Task Consume(ConsumeContext<AssistanceRequestCreatedEvent> context)
    {
        await providers.WaitUntilReadyAsync(context.CancellationToken);

        var message = context.Message;
        ScheduleFallback(
            message.RequestId,
            message.ServiceType,
            message.OriginLatitude,
            message.OriginLongitude,
            excludedProviderId: null);
    }

    public async Task Consume(ConsumeContext<ForceDispatchSearchEvent> context)
    {
        await providers.WaitUntilReadyAsync(context.CancellationToken);

        var message = context.Message;
        ScheduleFallback(
            message.RequestId,
            message.ServiceType,
            message.OriginLatitude,
            message.OriginLongitude,
            message.ExcludedProviderId);
    }

    private void ScheduleFallback(
        Guid requestId,
        ServiceType serviceType,
        double originLatitude,
        double originLongitude,
        Guid? excludedProviderId)
    {
        var fallbackTask = Task.Run(async () =>
        {
            try
            {
                using var http = httpClientFactory.CreateClient(SimulatorHttp.ClientName);
                await SimulatedProviderOfferHandler.HandleFallbackAsync(
                    http,
                    providers,
                    requestId,
                    serviceType,
                    originLatitude,
                    originLongitude,
                    excludedProviderId,
                    logger,
                    lifetime.ApplicationStopping);
            }
            catch (OperationCanceledException) when (lifetime.ApplicationStopping.IsCancellationRequested)
            {
                // Graceful shutdown
            }
            catch (Exception ex)
            {
                logger.LogWarning(
                    ex,
                    "Simulated fallback workflow failed for request {RequestId}.",
                    requestId);
            }
        }, lifetime.ApplicationStopping);

        providers.TrackTask(fallbackTask);
    }
}
