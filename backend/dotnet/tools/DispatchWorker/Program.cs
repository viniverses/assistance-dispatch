using System.Net.Http.Json;
using AssistanceDispatch.Application;
using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Infrastructure;

var builder = Host.CreateApplicationBuilder(args);

var apiBaseUrl = builder.Configuration["API_BASE_URL"]
    ?? throw new InvalidOperationException("API_BASE_URL is required for the dispatch worker.");
var workerToken = builder.Configuration["DispatchWorker:Token"]
    ?? throw new InvalidOperationException("DispatchWorker:Token is required for the dispatch worker.");
var apiBaseUri = new Uri(apiBaseUrl.TrimEnd('/') + "/");

builder.Services.AddApplication();
builder.Services.AddHttpClient<IDispatchNotifier, ApiDispatchNotifier>(client =>
{
    client.BaseAddress = apiBaseUri;
    client.Timeout = TimeSpan.FromSeconds(10);
    client.DefaultRequestHeaders.Add("X-Dispatch-Worker-Token", workerToken);
});
builder.Services.AddInfrastructure(builder.Configuration);

await builder.Build().RunAsync();

internal sealed class ApiDispatchNotifier(HttpClient http) : IDispatchNotifier
{
    public Task NotifyOfferSentAsync(
        Guid requestId,
        Guid providerId,
        int roundNumber,
        decimal radiusKilometers,
        CancellationToken ct = default) =>
        PostAsync("internal/dispatch/offer", new InternalOfferNotice(requestId, providerId, roundNumber, radiusKilometers), ct);

    public Task NotifyRequestStatusChangedAsync(
        Guid requestId,
        string status,
        Guid? providerId = null,
        decimal? finalAmount = null,
        string? currency = null,
        CancellationToken ct = default) =>
        PostAsync("internal/dispatch/status", new InternalStatusNotice(requestId, status, providerId, finalAmount, currency), ct);

    public Task NotifyOperatorNoProviderFoundAsync(
        Guid requestId,
        DateTimeOffset occurredAt,
        CancellationToken ct = default) =>
        PostAsync("internal/dispatch/no-provider", new InternalNoProviderNotice(requestId, occurredAt), ct);

    private async Task PostAsync<T>(string path, T payload, CancellationToken ct)
    {
        using var response = await http.PostAsJsonAsync(path, payload, ct);
        response.EnsureSuccessStatusCode();
    }

    private sealed record InternalOfferNotice(Guid RequestId, Guid ProviderId, int RoundNumber, decimal RadiusKilometers);

    private sealed record InternalStatusNotice(
        Guid RequestId,
        string Status,
        Guid? ProviderId,
        decimal? FinalAmount,
        string? Currency);

    private sealed record InternalNoProviderNotice(Guid RequestId, DateTimeOffset OccurredAt);
}
