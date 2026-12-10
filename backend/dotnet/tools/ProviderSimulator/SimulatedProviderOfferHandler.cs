using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.Logging;

namespace ProviderSimulator;

internal static class SimulatedProviderOfferHandler
{
    private const int MaxStepRetries = 3;

    public static async Task HandleOfferAsync(
        HttpClient http,
        SimulatedProvider provider,
        Guid requestId,
        int roundNumber,
        decimal radiusKm,
        ILogger logger,
        CancellationToken ct)
    {
        var delayMs = Random.Shared.Next(1000, 4000);
        logger.LogInformation(
            "[Offer] {ProviderName} thinking for {DelayMs}ms on request {RequestId} (Round {RoundNumber}, {RadiusKm} km).",
            provider.Name,
            delayMs,
            requestId,
            roundNumber,
            radiusKm);

        await Task.Delay(delayMs, ct);

        if (Random.Shared.NextDouble() > provider.AcceptChance)
        {
            using var declineResponse = await http.PostAsJsonAsync(
                $"api/requests/{requestId}/decline",
                new { providerId = provider.Id },
                ct);
            logger.LogInformation(
                "[Decline] {ProviderName} declined request {RequestId} (HTTP {StatusCode}).",
                provider.Name,
                requestId,
                (int)declineResponse.StatusCode);
            return;
        }

        using var acceptResponse = await http.PostAsJsonAsync(
            $"api/requests/{requestId}/accept",
            new { providerId = provider.Id },
            ct);

        if (acceptResponse.StatusCode == HttpStatusCode.Conflict)
        {
            logger.LogInformation(
                "[Lost Race] {ProviderName} tried to accept request {RequestId}, but another provider won (409).",
                provider.Name,
                requestId);
            return;
        }

        if (!acceptResponse.IsSuccessStatusCode)
        {
            logger.LogWarning(
                "[Accept Rejected] {ProviderName} got HTTP {StatusCode} for request {RequestId}.",
                provider.Name,
                (int)acceptResponse.StatusCode,
                requestId);
            return;
        }

        logger.LogInformation("[Accepted] {ProviderName} accepted request {RequestId}.", provider.Name, requestId);

        await Task.Delay(TimeSpan.FromSeconds(10), ct);

        var started = await PostStepWithRetryAsync(
            http,
            $"api/requests/{requestId}/start",
            new { providerId = provider.Id },
            "Start",
            provider.Name,
            requestId,
            logger,
            ct);

        if (!started)
        {
            return;
        }

        logger.LogInformation("[InProgress] {ProviderName} arrived and started service for request {RequestId}.", provider.Name, requestId);

        await Task.Delay(TimeSpan.FromSeconds(15), ct);
        var actualDistance = Math.Round((decimal)(Random.Shared.NextDouble() * 15.0 + 3.0), 2);

        var completed = await PostStepWithRetryAsync(
            http,
            $"api/requests/{requestId}/complete",
            new { providerId = provider.Id, actualDistanceKilometers = actualDistance },
            "Complete",
            provider.Name,
            requestId,
            logger,
            ct);

        if (completed)
        {
            logger.LogInformation(
                "[Completed] {ProviderName} finished request {RequestId} ({ActualDistanceKm} km).",
                provider.Name,
                requestId,
                actualDistance);
        }
    }

    private static async Task<bool> PostStepWithRetryAsync<TPayload>(
        HttpClient http,
        string path,
        TPayload payload,
        string stepName,
        string providerName,
        Guid requestId,
        ILogger logger,
        CancellationToken ct)
    {
        for (var attempt = 1; attempt <= MaxStepRetries; attempt++)
        {
            try
            {
                using var response = await http.PostAsJsonAsync(path, payload, ct);
                if (response.IsSuccessStatusCode)
                {
                    return true;
                }

                var isTransient = (int)response.StatusCode >= 500 ||
                                  response.StatusCode == HttpStatusCode.RequestTimeout ||
                                  response.StatusCode == HttpStatusCode.TooManyRequests;

                if (!isTransient || attempt == MaxStepRetries)
                {
                    logger.LogWarning(
                        "[{StepName} Failed] {ProviderName} got HTTP {StatusCode} for request {RequestId} (attempt {Attempt}/{MaxAttempts}).",
                        stepName,
                        providerName,
                        (int)response.StatusCode,
                        requestId,
                        attempt,
                        MaxStepRetries);
                    return false;
                }
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
            {
                logger.LogWarning(
                    ex,
                    "[{StepName} Transient Error] {ProviderName} on request {RequestId} (attempt {Attempt}/{MaxAttempts}).",
                    stepName,
                    providerName,
                    requestId,
                    attempt,
                    MaxStepRetries);

                if (attempt == MaxStepRetries)
                {
                    return false;
                }
            }

            await Task.Delay(TimeSpan.FromSeconds(attempt), ct);
        }

        return false;
    }
}
