using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using AssistanceDispatch.Application.Messaging;
using MassTransit;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

var builder = Host.CreateApplicationBuilder(args);

var positionalBaseUrl = args.FirstOrDefault(arg => !arg.StartsWith('-'));
var baseUrl = (positionalBaseUrl
    ?? builder.Configuration["API_BASE_URL"]
    ?? "http://localhost:5000").TrimEnd('/');
var rabbitMqUrl = builder.Configuration.GetConnectionString("RabbitMq")
    ?? "amqp://guest:guest@localhost:5672";

Console.WriteLine($"[Simulator] Connecting to Assistance Dispatch API at {baseUrl}");

builder.Services.AddSingleton<SimulatedProviderRegistry>();
builder.Services.AddHttpClient(SimulatorHttp.ClientName, client =>
{
    client.BaseAddress = new Uri(baseUrl + "/");
    client.Timeout = TimeSpan.FromSeconds(15);
});

// Consume offers directly from RabbitMQ via a temporary auto-delete queue.
// The API is a Vercel Function, so its SignalR groups are not shared with this
// persistent simulator process, and a temporary queue avoids stale message pile-up
// or cross-instance offer stealing.
builder.Services.AddMassTransit(x =>
{
    x.AddConsumer<SimulatedProviderOfferConsumer>();
    x.UsingRabbitMq((context, cfg) =>
    {
        cfg.Host(new Uri(rabbitMqUrl));
        cfg.ReceiveEndpoint($"provider-simulator-{Guid.NewGuid():N}", e =>
        {
            e.Durable = false;
            e.AutoDelete = true;
            e.ConfigureConsumer<SimulatedProviderOfferConsumer>(context);
        });
    });
});

builder.Services.AddHostedService<ProviderSimulatorWorker>();

await builder.Build().RunAsync();

internal static class SimulatorHttp
{
    public const string ClientName = "AssistanceDispatchApi";
}

internal sealed class SimulatedProviderRegistry
{
    private readonly ConcurrentDictionary<Guid, SimulatedProvider> _providers = new();

    public IEnumerable<SimulatedProvider> Values => _providers.Values;

    public void Add(SimulatedProvider provider) => _providers[provider.Id] = provider;

    public bool TryGetValue(Guid id, out SimulatedProvider provider) =>
        _providers.TryGetValue(id, out provider!);
}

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

        Console.WriteLine("[Simulator] Listening for offers on RabbitMQ. Press Ctrl+C to stop.");
        Console.WriteLine("[Simulator] Tip: create a request in Scalar (POST /api/requests) to watch providers compete!");

        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(30));
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                using var http = httpClientFactory.CreateClient(SimulatorHttp.ClientName);

                foreach (var provider in providers.Values)
                {
                    provider.Latitude += (Random.Shared.NextDouble() - 0.5) * 0.001;
                    provider.Longitude += (Random.Shared.NextDouble() - 0.5) * 0.001;

                    try
                    {
                        using var response = await http.PutAsJsonAsync(
                            $"api/providers/{provider.Id}/location",
                            new { latitude = provider.Latitude, longitude = provider.Longitude },
                            stoppingToken);
                        response.EnsureSuccessStatusCode();
                    }
                    catch (Exception ex) when (ex is not OperationCanceledException)
                    {
                        Console.WriteLine($"[GPS Error] {provider.Name}: {ex.Message}");
                    }
                }

                Console.WriteLine($"[GPS] Heartbeat sent for {providers.Values.Count()} providers.");
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            Console.WriteLine("[Simulator] Shutting down...");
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
                var existingOnline = await TryFetchOnlineProvidersAsync(http, stoppingToken);

                foreach (var seed in Seeds)
                {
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
                    Console.WriteLine($"[Simulator] Online: {provider.Name} ({provider.Id})");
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

    private static async Task<IReadOnlyList<OnlineProviderDto>> TryFetchOnlineProvidersAsync(
        HttpClient http,
        CancellationToken ct)
    {
        try
        {
            var result = await http.GetFromJsonAsync<List<OnlineProviderDto>>("api/providers", ct);
            return result ?? [];
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            return [];
        }
    }
}

internal sealed class SimulatedProviderOfferConsumer(
    SimulatedProviderRegistry providers,
    IHttpClientFactory httpClientFactory,
    IHostApplicationLifetime lifetime,
    ILogger<SimulatedProviderOfferConsumer> logger) : IConsumer<OfferSentEvent>
{
    public Task Consume(ConsumeContext<OfferSentEvent> context)
    {
        var offer = context.Message;
        if (!providers.TryGetValue(offer.ProviderId, out var provider))
        {
            return Task.CompletedTask;
        }

        logger.LogInformation(
            "Provider {ProviderName} received offer for request {RequestId} (round {RoundNumber}, {RadiusKm} km).",
            provider.Name,
            offer.RequestId,
            offer.RoundNumber,
            offer.RadiusKilometers);

        // Detach the simulated multi-step provider workflow from the RabbitMQ consume pipeline
        // so the message is acknowledged immediately and transient HTTP errors don't replay accept/start/complete.
        _ = Task.Run(async () =>
        {
            try
            {
                using var http = httpClientFactory.CreateClient(SimulatorHttp.ClientName);
                await SimulatedProviderOfferHandler.HandleOfferAsync(
                    http,
                    provider,
                    offer.RequestId,
                    offer.RoundNumber,
                    offer.RadiusKilometers,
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

        return Task.CompletedTask;
    }
}

internal static class SimulatedProviderOfferHandler
{
    public static async Task HandleOfferAsync(
        HttpClient http,
        SimulatedProvider provider,
        Guid requestId,
        int roundNumber,
        decimal radiusKm,
        CancellationToken ct)
    {
        var delayMs = Random.Shared.Next(1000, 4000);
        Console.WriteLine($"[Offer] {provider.Name} received offer for {requestId} (Round {roundNumber}, {radiusKm} km). Thinking for {delayMs}ms...");

        await Task.Delay(delayMs, ct);

        if (Random.Shared.NextDouble() > provider.AcceptChance)
        {
            using var declineResponse = await http.PostAsJsonAsync(
                $"api/requests/{requestId}/decline",
                new { providerId = provider.Id },
                ct);
            Console.WriteLine($"[Decline] {provider.Name} declined {requestId} (HTTP {(int)declineResponse.StatusCode}).");
            return;
        }

        using var acceptResponse = await http.PostAsJsonAsync(
            $"api/requests/{requestId}/accept",
            new { providerId = provider.Id },
            ct);

        if (acceptResponse.StatusCode == HttpStatusCode.Conflict)
        {
            Console.WriteLine($"[Lost Race] {provider.Name} tried to accept {requestId}, but another provider won (409 Conflict).");
            return;
        }

        if (!acceptResponse.IsSuccessStatusCode)
        {
            Console.WriteLine($"[Accept Rejected] {provider.Name} got HTTP {(int)acceptResponse.StatusCode} for {requestId}.");
            return;
        }

        Console.WriteLine($"[WON!] {provider.Name} accepted request {requestId}!");

        // Simulate driving to location, starting service, and completing it
        await Task.Delay(TimeSpan.FromSeconds(10), ct);
        using var startResponse = await http.PostAsJsonAsync(
            $"api/requests/{requestId}/start",
            new { providerId = provider.Id },
            ct);

        if (!startResponse.IsSuccessStatusCode)
        {
            return;
        }

        Console.WriteLine($"[InProgress] {provider.Name} arrived and started service for {requestId}.");

        await Task.Delay(TimeSpan.FromSeconds(15), ct);
        var actualDistance = Math.Round((decimal)(Random.Shared.NextDouble() * 15.0 + 3.0), 2);
        using var completeResponse = await http.PostAsJsonAsync(
            $"api/requests/{requestId}/complete",
            new { providerId = provider.Id, actualDistanceKilometers = actualDistance },
            ct);

        if (completeResponse.IsSuccessStatusCode)
        {
            var body = await completeResponse.Content.ReadAsStringAsync(ct);
            Console.WriteLine($"[Completed] {provider.Name} finished {requestId} ({actualDistance} km) -> {body}");
        }
    }
}

sealed record ProviderSeed(string Name, string PhoneNumber, string[] Services, double Latitude, double Longitude, double AcceptChance);
sealed record RegisterProviderDto(Guid ProviderId, string Name, bool IsAvailable);
sealed record OnlineProviderDto(Guid Id, string Name, Guid? ActiveRequestId);

sealed class SimulatedProvider(Guid id, string name, double latitude, double longitude, double acceptChance)
{
    public Guid Id { get; } = id;
    public string Name { get; } = name;
    public double Latitude { get; set; } = latitude;
    public double Longitude { get; set; } = longitude;
    public double AcceptChance { get; } = acceptChance;
}
