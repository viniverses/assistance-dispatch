using System.Net.Http.Json;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace ProviderSimulator;

internal sealed class ProviderSimulatorWorker(
    SimulatedProviderRegistry providers,
    IHttpClientFactory httpClientFactory,
    ILogger<ProviderSimulatorWorker> logger) : BackgroundService
{
    private static readonly ProviderSeed[] Seeds =
    [
        new("Carlos Tow (Near ~2.5km)", "+55 (11) 98742-1045", ["TowTruck", "Flatbed"], -23.561414, -46.6558819, AcceptChance: 0.75),
        new("Ana Tow (Near ~3.0km)", "+55 (11) 99123-4480", ["TowTruck"], -23.5355, -46.6500, AcceptChance: 0.75),
        new("Bruno Flatbed (Mid ~9.5km)", "+55 (11) 97415-8821", ["TowTruck", "Flatbed"], -23.626111, -46.656389, AcceptChance: 0.90),
        new("Diana Taxi (Near ~2.0km)", "+55 (11) 96330-2219", ["Taxi"], -23.5450, -46.6480, AcceptChance: 0.85)
    ];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await RegisterProvidersWithRetryAsync(stoppingToken);
        providers.MarkReady();

        logger.LogInformation("Listening for offers on RabbitMQ. Press Ctrl+C to stop.");

        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(30));
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                using var http = httpClientFactory.CreateClient(SimulatorHttp.ClientName);

                var updatedCount = 0;
                foreach (var provider in providers.Values)
                {
                    try
                    {
                        using var response = await http.PutAsJsonAsync(
                            $"api/providers/{provider.Id}/location",
                            new { latitude = provider.Latitude, longitude = provider.Longitude },
                            stoppingToken);
                        response.EnsureSuccessStatusCode();
                        updatedCount++;
                    }
                    catch (Exception ex) when (ex is not OperationCanceledException)
                    {
                        logger.LogWarning(ex, "GPS heartbeat failed for provider {ProviderName} ({ProviderId}).", provider.Name, provider.Id);
                    }
                }

                logger.LogInformation("GPS heartbeat sent for {UpdatedCount} simulated providers.", updatedCount);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            logger.LogInformation("Shutting down simulator and waiting for in-flight offer tasks...");
            await providers.WaitForInFlightTasksAsync();
        }
    }

    private async Task RegisterProvidersWithRetryAsync(CancellationToken stoppingToken)
    {
        var attempt = 0;

        while (!stoppingToken.IsCancellationRequested)
        {
            attempt++;
            try
            {
                using var http = httpClientFactory.CreateClient(SimulatorHttp.ClientName);
                var existingOnline = await FetchOnlineProvidersAsync(http, stoppingToken);

                foreach (var seed in Seeds)
                {
                    if (providers.ContainsName(seed.Name))
                    {
                        continue;
                    }

                    var existing = existingOnline.FirstOrDefault(p =>
                        string.Equals(p.Name, seed.Name, StringComparison.Ordinal) &&
                        p.ActiveRequestId is null);

                    Guid providerId;
                    if (existing is not null)
                    {
                        providerId = existing.Id;
                    }
                    else
                    {
                        using var registerResponse = await http.PostAsJsonAsync(
                            "api/providers",
                            new { name = seed.Name, phoneNumber = seed.PhoneNumber, supportedServices = seed.Services },
                            stoppingToken);

                        registerResponse.EnsureSuccessStatusCode();
                        var created = await registerResponse.Content.ReadFromJsonAsync<RegisterProviderDto>(stoppingToken)
                            ?? throw new InvalidOperationException("Failed to deserialize created provider.");
                        providerId = created.ProviderId;
                    }

                    var provider = new SimulatedProvider(
                        providerId,
                        seed.Name,
                        seed.Latitude,
                        seed.Longitude,
                        seed.AcceptChance);

                    using var availabilityResponse = await http.PatchAsJsonAsync(
                        $"api/providers/{provider.Id}/availability",
                        new { isAvailable = true },
                        stoppingToken);
                    availabilityResponse.EnsureSuccessStatusCode();

                    using var locationResponse = await http.PutAsJsonAsync(
                        $"api/providers/{provider.Id}/location",
                        new { latitude = provider.Latitude, longitude = provider.Longitude },
                        stoppingToken);
                    locationResponse.EnsureSuccessStatusCode();

                    providers.Add(provider);
                    logger.LogInformation("Simulated provider online: {ProviderName} ({ProviderId})", provider.Name, provider.Id);
                }

                return;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                var delay = TimeSpan.FromSeconds(Math.Min(attempt * 2, 15));
                logger.LogWarning(
                    ex,
                    "Failed to initialize simulated providers (attempt {Attempt}); retrying in {DelaySeconds}s.",
                    attempt,
                    delay.TotalSeconds);
                await Task.Delay(delay, stoppingToken);
            }
        }
    }

    private static async Task<IReadOnlyList<OnlineProviderDto>> FetchOnlineProvidersAsync(
        HttpClient http,
        CancellationToken ct)
    {
        using var response = await http.GetAsync("api/providers", ct);
        response.EnsureSuccessStatusCode();
        var result = await response.Content.ReadFromJsonAsync<List<OnlineProviderDto>>(ct);
        return result ?? [];
    }
}
