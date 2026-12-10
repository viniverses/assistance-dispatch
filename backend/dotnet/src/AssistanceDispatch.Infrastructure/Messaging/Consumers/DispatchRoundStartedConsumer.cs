using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Messaging;
using AssistanceDispatch.Domain.ValueObjects;
using AssistanceDispatch.Infrastructure.Messaging.Saga;
using MassTransit;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace AssistanceDispatch.Infrastructure.Messaging.Consumers;

public sealed class DispatchRoundStartedConsumer(
    IProviderRepository providerRepository,
    IOptions<DispatchOptions> optionsAccessor,
    TimeProvider timeProvider,
    ILogger<DispatchRoundStartedConsumer> logger) : IConsumer<DispatchRoundStartedEvent>
{
    public async Task Consume(ConsumeContext<DispatchRoundStartedEvent> context)
    {
        var message = context.Message;
        var options = optionsAccessor.Value;
        var now = timeProvider.GetUtcNow();
        var locationUpdatedAfter = now.AddMinutes(-options.MaxLocationAgeMinutes);

        var origin = Location.Create(message.OriginLatitude, message.OriginLongitude);
        var radius = Radius.FromKilometers(message.RadiusKilometers);

        var eligibleProviders = await providerRepository.FindEligibleWithinRadiusAsync(
            origin,
            radius,
            message.ServiceType,
            locationUpdatedAfter,
            message.ExcludedProviderIds,
            options.MaxCandidatesPerRound,
            context.CancellationToken);

        logger.LogInformation(
            "Dispatch round {RoundNumber} ({RadiusKm} km) for request {RequestId}: found {ProviderCount} eligible provider(s).",
            message.RoundNumber,
            message.RadiusKilometers,
            message.RequestId,
            eligibleProviders.Count);

        foreach (var provider in eligibleProviders)
        {
            await context.Publish(
                new OfferSentEvent(
                    message.RequestId,
                    provider.Id,
                    message.RoundNumber,
                    message.RadiusKilometers,
                    now),
                context.CancellationToken);
        }
    }
}
