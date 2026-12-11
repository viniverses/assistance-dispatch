using AssistanceDispatch.Application.Messaging;
using MassTransit;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace ProviderSimulator;

internal sealed class SimulatedProviderOfferConsumer(
    SimulatedProviderRegistry providers,
    IHttpClientFactory httpClientFactory,
    IHostApplicationLifetime lifetime,
    ILogger<SimulatedProviderOfferConsumer> logger) : IConsumer<OfferSentEvent>
{
    public async Task Consume(ConsumeContext<OfferSentEvent> context)
    {
        await providers.WaitUntilReadyAsync(context.CancellationToken);

        var offer = context.Message;
        if (!providers.TryGetValue(offer.ProviderId, out var provider))
        {
            return;
        }

        logger.LogInformation(
            "Provider {ProviderName} received offer for request {RequestId} (round {RoundNumber}, {RadiusKm} km).",
            provider.Name,
            offer.RequestId,
            offer.RoundNumber,
            offer.RadiusKilometers);

        // Detach the simulated multi-step provider workflow from the RabbitMQ consume pipeline
        // so the message is acknowledged immediately and transient HTTP errors don't replay accept/start/complete.
        var workflowTask = Task.Run(async () =>
        {
            try
            {
                using var http = httpClientFactory.CreateClient(SimulatorHttp.ClientName);
                await SimulatedProviderOfferHandler.HandleOfferAsync(
                    http,
                    providers,
                    provider,
                    offer.RequestId,
                    offer.RoundNumber,
                    offer.RadiusKilometers,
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
                    "Simulated offer workflow failed for provider {ProviderName} on request {RequestId}.",
                    provider.Name,
                    offer.RequestId);
            }
        }, lifetime.ApplicationStopping);

        providers.TrackTask(workflowTask);
    }
}
