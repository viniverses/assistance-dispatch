using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;

var baseUrl = args.Length > 0
    ? args[0].TrimEnd('/')
    : Environment.GetEnvironmentVariable("API_BASE_URL")?.TrimEnd('/') ?? "http://localhost:5000";

Console.WriteLine($"[Simulator] Connecting to Assistance Dispatch API at {baseUrl}");

using var cts = new CancellationTokenSource();
Console.CancelKeyPress += (_, e) =>
{
    e.Cancel = true;
    cts.Cancel();
    Console.WriteLine("\n[Simulator] Shutting down...");
};

using var http = new HttpClient { BaseAddress = new Uri(baseUrl) };

var seeds = new[]
{
    new ProviderSeed("Carlos Tow (Near ~2.5km)", "+55 (11) 98742-1045", ["TowTruck", "Flatbed"], -23.561414, -46.6558819, AcceptChance: 0.75),
    new ProviderSeed("Ana Tow (Near ~3.0km)", "+55 (11) 99123-4480", ["TowTruck"], -23.5355, -46.6500, AcceptChance: 0.75),
    new ProviderSeed("Bruno Flatbed (Mid ~9.5km)", "+55 (11) 97415-8821", ["TowTruck", "Flatbed"], -23.626111, -46.656389, AcceptChance: 0.90),
    new ProviderSeed("Diana Taxi (Near ~2.0km)", "+55 (11) 96330-2219", ["Taxi"], -23.5450, -46.6480, AcceptChance: 0.85)
};

var simulatedProviders = new Dictionary<Guid, SimulatedProvider>();

// 1. Register providers, set available, and send initial GPS
foreach (var seed in seeds)
{
    var registerResponse = await http.PostAsJsonAsync(
        "/api/providers",
        new { name = seed.Name, phoneNumber = seed.PhoneNumber, supportedServices = seed.Services },
        cts.Token);

    registerResponse.EnsureSuccessStatusCode();
    var created = await registerResponse.Content.ReadFromJsonAsync<RegisterProviderDto>(cts.Token)
        ?? throw new InvalidOperationException("Failed to deserialize created provider.");

    var provider = new SimulatedProvider(
        created.ProviderId,
        seed.Name,
        seed.Latitude,
        seed.Longitude,
        seed.AcceptChance);

    await http.PatchAsJsonAsync(
        $"/api/providers/{provider.Id}/availability",
        new { isAvailable = true },
        cts.Token);

    await http.PutAsJsonAsync(
        $"/api/providers/{provider.Id}/location",
        new { latitude = provider.Latitude, longitude = provider.Longitude },
        cts.Token);

    simulatedProviders[provider.Id] = provider;
    Console.WriteLine($"[Simulator] Online: {provider.Name} ({provider.Id})");
}

// 2. Connect to SignalR Hub and subscribe to provider + operator groups
var hub = new HubConnectionBuilder()
    .WithUrl($"{baseUrl}/hubs/dispatch")
    .WithAutomaticReconnect()
    .Build();

hub.On<JsonElement>("OfferReceived", payload =>
{
    var requestId = payload.GetProperty("requestId").GetGuid();
    var providerId = payload.GetProperty("providerId").GetGuid();
    var roundNumber = payload.GetProperty("roundNumber").GetInt32();
    var radiusKm = payload.GetProperty("radiusKilometers").GetDecimal();

    if (!simulatedProviders.TryGetValue(providerId, out var provider))
    {
        return;
    }

    _ = Task.Run(() => HandleOfferAsync(http, provider, requestId, roundNumber, radiusKm, cts.Token), cts.Token);
});

hub.On<JsonElement>("NoProviderFoundAlert", payload =>
{
    var requestId = payload.GetProperty("requestId").GetGuid();
    Console.WriteLine($"[Operator Alert] NoProviderFound for request {requestId}!");
});

hub.On<JsonElement>("RequestStatusChanged", payload =>
{
    var requestId = payload.GetProperty("requestId").GetGuid();
    var status = payload.GetProperty("status").GetString();
    Console.WriteLine($"[Status] Request {requestId} -> {status}");
});

await hub.StartAsync(cts.Token);
await hub.InvokeAsync("JoinOperatorGroup", cts.Token);

foreach (var providerId in simulatedProviders.Keys)
{
    await hub.InvokeAsync("JoinProviderGroup", providerId, cts.Token);
}

Console.WriteLine("[Simulator] Listening for offers on SignalR (/hubs/dispatch). Press Ctrl+C to stop.");
Console.WriteLine("[Simulator] Tip: create a request in Scalar (POST /api/requests) to watch providers compete!");

// 3. Periodic GPS heartbeat every 30s to keep locations fresh (RN-02)
using var timer = new PeriodicTimer(TimeSpan.FromSeconds(30));
try
{
    while (await timer.WaitForNextTickAsync(cts.Token))
    {
        foreach (var provider in simulatedProviders.Values)
        {
            provider.Latitude += (Random.Shared.NextDouble() - 0.5) * 0.001;
            provider.Longitude += (Random.Shared.NextDouble() - 0.5) * 0.001;

            try
            {
                await http.PutAsJsonAsync(
                    $"/api/providers/{provider.Id}/location",
                    new { latitude = provider.Latitude, longitude = provider.Longitude },
                    cts.Token);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                Console.WriteLine($"[GPS Error] {provider.Name}: {ex.Message}");
            }
        }

        Console.WriteLine($"[GPS] Heartbeat sent for {simulatedProviders.Count} providers.");
    }
}
catch (OperationCanceledException)
{
    // Graceful shutdown
}
finally
{
    await hub.DisposeAsync();
}

static async Task HandleOfferAsync(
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
        var declineResponse = await http.PostAsJsonAsync(
            $"/api/requests/{requestId}/decline",
            new { providerId = provider.Id },
            ct);
        Console.WriteLine($"[Decline] {provider.Name} declined {requestId} (HTTP {(int)declineResponse.StatusCode}).");
        return;
    }

    var acceptResponse = await http.PostAsJsonAsync(
        $"/api/requests/{requestId}/accept",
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
    await Task.Delay(TimeSpan.FromSeconds(5), ct);
    var startResponse = await http.PostAsJsonAsync(
        $"/api/requests/{requestId}/start",
        new { providerId = provider.Id },
        ct);

    if (!startResponse.IsSuccessStatusCode)
    {
        return;
    }

    Console.WriteLine($"[InProgress] {provider.Name} arrived and started service for {requestId}.");

    await Task.Delay(TimeSpan.FromSeconds(5), ct);
    var actualDistance = Math.Round((decimal)(Random.Shared.NextDouble() * 15.0 + 3.0), 2);
    var completeResponse = await http.PostAsJsonAsync(
        $"/api/requests/{requestId}/complete",
        new { providerId = provider.Id, actualDistanceKilometers = actualDistance },
        ct);

    if (completeResponse.IsSuccessStatusCode)
    {
        var body = await completeResponse.Content.ReadAsStringAsync(ct);
        Console.WriteLine($"[Completed] {provider.Name} finished {requestId} ({actualDistance} km) -> {body}");
    }
}

sealed record ProviderSeed(string Name, string PhoneNumber, string[] Services, double Latitude, double Longitude, double AcceptChance);
sealed record RegisterProviderDto(Guid ProviderId, string Name, bool IsAvailable);

sealed class SimulatedProvider(Guid id, string name, double latitude, double longitude, double acceptChance)
{
    public Guid Id { get; } = id;
    public string Name { get; } = name;
    public double Latitude { get; set; } = latitude;
    public double Longitude { get; set; } = longitude;
    public double AcceptChance { get; } = acceptChance;
}
