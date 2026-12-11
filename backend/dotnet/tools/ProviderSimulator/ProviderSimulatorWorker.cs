using System.Net.Http.Json;
using AssistanceDispatch.Domain.Enums;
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
        new("Auto Socorro Paulista #01", "+55 (11) 98742-1045", ["TowTruck", "Flatbed"], -23.561414, -46.655882, AcceptChance: 0.80),
        new("Guincho Bandeirantes #04", "+55 (11) 99123-4480", ["TowTruck"], -23.535500, -46.650000, AcceptChance: 0.75),
        new("Plataforma Sul Express #07", "+55 (11) 97415-8821", ["TowTruck", "Flatbed"], -23.626111, -46.656389, AcceptChance: 0.90),
        new("Rádio Táxi Jardins #12", "+55 (11) 96330-2219", ["Taxi"], -23.545000, -46.648000, AcceptChance: 0.85),
        new("Resgate Pinheiros #02", "+55 (11) 98214-7730", ["TowTruck", "Flatbed"], -23.566800, -46.692800, AcceptChance: 0.80),
        new("Guincho Tatuapé 24h #09", "+55 (11) 99451-3108", ["TowTruck"], -23.540600, -46.576600, AcceptChance: 0.80),
        new("Plataforma Barra Funda #05", "+55 (11) 97608-5592", ["Flatbed", "TowTruck"], -23.525500, -46.667500, AcceptChance: 0.85),
        new("Táxi Metropolitano Vila Mariana #18", "+55 (11) 96890-4127", ["Taxi"], -23.589500, -46.634700, AcceptChance: 0.85),
        new("Socorro Express Mooca #06", "+55 (11) 98537-6041", ["TowTruck"], -23.554200, -46.597500, AcceptChance: 0.75),
        new("Táxi Executivo Santana #21", "+55 (11) 99276-1984", ["Taxi"], -23.502300, -46.625100, AcceptChance: 0.85)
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

                    var supportedServices = seed.Services
                        .Select(s => Enum.Parse<ServiceType>(s, ignoreCase: true))
                        .ToArray();

                    var provider = new SimulatedProvider(
                        providerId,
                        seed.Name,
                        supportedServices,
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
