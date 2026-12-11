using System.Net;
using System.Net.Http.Json;
using AssistanceDispatch.Domain.Enums;
using Microsoft.Extensions.Logging;

namespace ProviderSimulator;

internal static class SimulatedProviderOfferHandler
{
    private const int MaxStepRetries = 3;
    private const int FastMinDelayMs = 1500;
    private const int FastMaxDelayMs = 4000;
    private const int HumanYieldMinDelayMs = 15000;
    private const int HumanYieldMaxDelayMs = 20000;
    private const int FallbackInitialMinDelayMs = 10000;
    private const int FallbackInitialMaxDelayMs = 15000;
    private const int FallbackRetryIntervalMs = 5000;
    private const int FallbackMaxDurationSeconds = 50;
    private const int EstimatedArrivalMinutes = 1;

    public static async Task HandleOfferAsync(
        HttpClient http,
        SimulatedProviderRegistry registry,
        SimulatedProvider provider,
        Guid requestId,
        int roundNumber,
        decimal radiusKm,
        ILogger logger,
        CancellationToken ct)
    {
        var (_, availableHumanCount) = await FetchOnlineProvidersSnapshotAsync(http, registry, logger, ct);
        var delayMs = availableHumanCount > 0
            ? Random.Shared.Next(HumanYieldMinDelayMs, HumanYieldMaxDelayMs)
            : Random.Shared.Next(FastMinDelayMs, FastMaxDelayMs);

        if (availableHumanCount > 0)
        {
            logger.LogInformation(
                "[Offer] {ProviderName} detected {HumanCount} available human provider(s); yielding for {DelayMs}ms on request {RequestId} (Round {RoundNumber}, {RadiusKm} km).",
                provider.Name,
                availableHumanCount,
                delayMs,
                requestId,
                roundNumber,
                radiusKm);
        }
        else
        {
            logger.LogInformation(
                "[Offer] {ProviderName} thinking for {DelayMs}ms on request {RequestId} (Round {RoundNumber}, {RadiusKm} km).",
                provider.Name,
                delayMs,
                requestId,
                roundNumber,
                radiusKm);
        }

        await Task.Delay(delayMs, ct);

        // Only simulate random declines when a real provider is available; otherwise guarantee fast acceptance.
        if (availableHumanCount > 0 && Random.Shared.NextDouble() > provider.AcceptChance)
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

        await TryAcceptAndExecuteLifecycleAsync(http, provider, requestId, logger, ct);
    }

    public static async Task HandleFallbackAsync(
        HttpClient http,
        SimulatedProviderRegistry registry,
        Guid requestId,
        ServiceType serviceType,
        double originLatitude,
        double originLongitude,
        Guid? excludedProviderId,
        ILogger logger,
        CancellationToken ct)
    {
        var deadline = DateTimeOffset.UtcNow.AddSeconds(FallbackMaxDurationSeconds);
        var initialDelayMs = Random.Shared.Next(FallbackInitialMinDelayMs, FallbackInitialMaxDelayMs);

        await Task.Delay(initialDelayMs, ct);

        while (!ct.IsCancellationRequested)
        {
            var isSearching = await IsRequestStillSearchingAsync(http, requestId, logger, ct);
            if (isSearching == false)
            {
                return;
            }

            if (isSearching == true)
            {
                var (onlineProviders, availableHumanCount) = await FetchOnlineProvidersSnapshotAsync(http, registry, logger, ct);
                if (availableHumanCount > 0)
                {
                    logger.LogInformation(
                        "[Fallback] Skipping auto-accept for request {RequestId}; {HumanCount} available human provider(s) online.",
                        requestId,
                        availableHumanCount);
                    return;
                }

                var busyProviderIds = onlineProviders
                    .Where(p => p.ActiveRequestId is not null)
                    .Select(p => p.Id)
                    .ToHashSet();

                var candidates = registry.Values
                    .Where(p =>
                        p.Supports(serviceType) &&
                        p.Id != excludedProviderId &&
                        !busyProviderIds.Contains(p.Id))
                    .OrderBy(p => CalculateDistanceKm(p.Latitude, p.Longitude, originLatitude, originLongitude))
                    .ToArray();

                foreach (var candidate in candidates)
                {
                    logger.LogInformation(
                        "[Fallback] No human providers online; {ProviderName} auto-accepting request {RequestId} ({ServiceType}) within 1-minute SLA.",
                        candidate.Name,
                        requestId,
                        serviceType);

                    var accepted = await TryAcceptAndExecuteLifecycleAsync(http, candidate, requestId, logger, ct);
                    if (accepted)
                    {
                        return;
                    }

                    // If another provider won the request in the meantime, stop immediately.
                    if (await IsRequestStillSearchingAsync(http, requestId, logger, ct) == false)
                    {
                        return;
                    }
                }
            }

            var remaining = deadline - DateTimeOffset.UtcNow;
            if (remaining <= TimeSpan.Zero)
            {
                logger.LogWarning(
                    "[Fallback] Could not auto-accept request {RequestId} ({ServiceType}) before the {MaxSeconds}s fallback window expired.",
                    requestId,
                    serviceType,
                    FallbackMaxDurationSeconds);
                return;
            }

            var retryDelay = remaining < TimeSpan.FromMilliseconds(FallbackRetryIntervalMs)
                ? remaining
                : TimeSpan.FromMilliseconds(FallbackRetryIntervalMs);
            await Task.Delay(retryDelay, ct);
        }
    }

    private static async Task<bool> TryAcceptAndExecuteLifecycleAsync(
        HttpClient http,
        SimulatedProvider provider,
        Guid requestId,
        ILogger logger,
        CancellationToken ct)
    {
        const int estimatedArrivalMinutes = EstimatedArrivalMinutes;
        using var acceptResponse = await http.PostAsJsonAsync(
            $"api/requests/{requestId}/accept",
            new { providerId = provider.Id, estimatedArrivalMinutes },
            ct);

        if (acceptResponse.StatusCode == HttpStatusCode.Conflict)
        {
            logger.LogInformation(
                "[Lost Race] {ProviderName} tried to accept request {RequestId}, but another provider won or provider is busy (409).",
                provider.Name,
                requestId);
            return false;
        }

        if (!acceptResponse.IsSuccessStatusCode)
        {
            logger.LogWarning(
                "[Accept Rejected] {ProviderName} got HTTP {StatusCode} for request {RequestId}.",
                provider.Name,
                (int)acceptResponse.StatusCode,
                requestId);
            return false;
        }

        logger.LogInformation(
            "[Accepted] {ProviderName} accepted request {RequestId} (ETA {EstimatedArrivalMinutes} min); driving to pick-up.",
            provider.Name,
            requestId,
            estimatedArrivalMinutes);

        await Task.Delay(TimeSpan.FromMinutes(estimatedArrivalMinutes), ct);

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
            return true;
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

        return true;
    }

    private static async Task<bool?> IsRequestStillSearchingAsync(
        HttpClient http,
        Guid requestId,
        ILogger logger,
        CancellationToken ct)
    {
        try
        {
            using var response = await http.GetAsync($"api/requests/{requestId}", ct);
            if (response.StatusCode == HttpStatusCode.NotFound)
            {
                return false;
            }

            if (!response.IsSuccessStatusCode)
            {
                return null;
            }

            var request = await response.Content.ReadFromJsonAsync<RequestStatusDto>(ct);
            if (request is null)
            {
                return null;
            }

            return string.Equals(request.Status, nameof(AssistanceRequestStatus.Searching), StringComparison.OrdinalIgnoreCase);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogDebug(ex, "Could not query status for request {RequestId} during fallback check.", requestId);
            return null;
        }
    }

    private static async Task<(IReadOnlyList<OnlineProviderDto> OnlineProviders, int AvailableHumanCount)> FetchOnlineProvidersSnapshotAsync(
        HttpClient http,
        SimulatedProviderRegistry registry,
        ILogger logger,
        CancellationToken ct)
    {
        try
        {
            using var response = await http.GetAsync("api/providers", ct);
            if (!response.IsSuccessStatusCode)
            {
                return ([], 0);
            }

            var onlineProviders = await response.Content.ReadFromJsonAsync<List<OnlineProviderDto>>(ct);
            if (onlineProviders is null || onlineProviders.Count == 0)
            {
                return ([], 0);
            }

            var availableHumanCount = onlineProviders.Count(p =>
                !registry.ContainsId(p.Id) &&
                !registry.ContainsName(p.Name) &&
                p.ActiveRequestId is null);

            return (onlineProviders, availableHumanCount);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogDebug(ex, "Could not query online providers for adaptive delay; falling back to fast mode.");
            return ([], 0);
        }
    }

    private static double CalculateDistanceKm(double lat1, double lon1, double lat2, double lon2)
    {
        const double earthRadiusKm = 6371.0;
        var dLat = DegreesToRadians(lat2 - lat1);
        var dLon = DegreesToRadians(lon2 - lon1);
        var a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) +
                Math.Cos(DegreesToRadians(lat1)) * Math.Cos(DegreesToRadians(lat2)) *
                Math.Sin(dLon / 2) * Math.Sin(dLon / 2);
        var c = 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
        return earthRadiusKm * c;
    }

    private static double DegreesToRadians(double degrees) => degrees * (Math.PI / 180.0);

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
