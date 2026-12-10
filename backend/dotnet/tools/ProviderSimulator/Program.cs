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

var positionalBaseUrl = args.FirstOrDefault(arg =>
    Uri.TryCreate(arg, UriKind.Absolute, out var uri) &&
    (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps));

var baseUrl = (positionalBaseUrl
    ?? builder.Configuration["API_BASE_URL"]
    ?? "http://localhost:5000").TrimEnd('/');
var rabbitMqUrl = builder.Configuration.GetConnectionString("RabbitMq")
    ?? "amqp://guest:guest@localhost:5672";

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

var host = builder.Build();
var startupLogger = host.Services.GetRequiredService<ILoggerFactory>().CreateLogger("ProviderSimulator");
startupLogger.LogInformation("Connecting to Assistance Dispatch API at {BaseUrl}", baseUrl);

await host.RunAsync();

internal static class SimulatorHttp
{
    public const string ClientName = "AssistanceDispatchApi";
}

internal sealed class SimulatedProviderRegistry
{
    private readonly ConcurrentDictionary<Guid, SimulatedProvider> _providers = new();
    private readonly ConcurrentDictionary<string, Guid> _idsByName = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<Guid, Task> _inFlightTasks = new();
    private readonly TaskCompletionSource _readyTcs = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public IEnumerable<SimulatedProvider> Values => _providers.Values;

    public bool ContainsName(string name) => _idsByName.ContainsKey(name);

    public void Add(SimulatedProvider provider)
    {
        _providers[provider.Id] = provider;
        _idsByName[provider.Name] = provider.Id;
    }

    public bool TryGetValue(Guid id, out SimulatedProvider provider) =>
        _providers.TryGetValue(id, out provider!);

    public void MarkReady() => _readyTcs.TrySetResult();

    public Task WaitUntilReadyAsync(CancellationToken ct) => _readyTcs.Task.WaitAsync(ct);

    public void TrackTask(Task task)
    {
        var key = Guid.NewGuid();
        _inFlightTasks[key] = task;
        _ = task.ContinueWith(_ => _inFlightTasks.TryRemove(key, out var _), TaskScheduler.Default);
    }

    public Task WaitForInFlightTasksAsync() => Task.WhenAll(_inFlightTasks.Values);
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
