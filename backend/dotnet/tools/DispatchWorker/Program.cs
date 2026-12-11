using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.ValueObjects;
using AssistanceDispatch.Infrastructure;
using AssistanceDispatch.Infrastructure.Messaging;
using AssistanceDispatch.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

var builder = Host.CreateApplicationBuilder(args);

var apiBaseUrl = builder.Configuration["API_BASE_URL"]
    ?? throw new InvalidOperationException("API_BASE_URL is required for the dispatch worker.");
var workerToken = builder.Configuration["DispatchWorker:Token"]
    ?? throw new InvalidOperationException("DispatchWorker:Token is required for the dispatch worker.");
var apiBaseUri = new Uri(apiBaseUrl.TrimEnd('/') + "/");

builder.Services.AddHttpClient<IDispatchNotifier, ApiDispatchNotifier>(client =>
{
    client.BaseAddress = apiBaseUri;
    client.Timeout = TimeSpan.FromSeconds(10);
    client.DefaultRequestHeaders.Add(InternalDispatchConstants.WorkerTokenHeader, workerToken);
});
builder.Services.AddInfrastructure(builder.Configuration);

var host = builder.Build();

if (!EF.IsDesignTime && host.Services.GetRequiredService<IConfiguration>().GetValue("Database:AutoMigrate", true))
{
    await using var scope = host.Services.CreateAsyncScope();
    var dbContext = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await dbContext.Database.MigrateAsync();
}

await host.RunAsync();

internal sealed class ApiDispatchNotifier(
    HttpClient http,
    ILogger<ApiDispatchNotifier> logger) : IDispatchNotifier
{
    private const int MaxAttempts = 3;
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    public Task NotifyOfferSentAsync(
        Guid requestId,
        Guid providerId,
        int roundNumber,
        decimal radiusKilometers,
        CancellationToken ct = default) =>
        PostWithRetryAsync(
            InternalDispatchConstants.OfferPath,
            new InternalOfferNotice(requestId, providerId, roundNumber, radiusKilometers),
            ct);

    public Task NotifyRequestStatusChangedAsync(
        Guid requestId,
        AssistanceRequestStatus status,
        Guid? providerId = null,
        Money? finalPrice = null,
        CancellationToken ct = default) =>
        PostWithRetryAsync(
            InternalDispatchConstants.StatusPath,
            new InternalStatusNotice(requestId, status, providerId, finalPrice?.Amount, finalPrice?.Currency),
            ct);

    public Task NotifyOperatorNoProviderFoundAsync(
        Guid requestId,
        DateTimeOffset occurredAt,
        CancellationToken ct = default) =>
        PostWithRetryAsync(
            InternalDispatchConstants.NoProviderPath,
            new InternalNoProviderNotice(requestId, occurredAt),
            ct);

    private async Task PostWithRetryAsync<T>(string path, T payload, CancellationToken ct)
    {
        for (var attempt = 1; attempt <= MaxAttempts; attempt++)
        {
            try
            {
                using var response = await http.PostAsJsonAsync(path, payload, JsonOptions, ct);
                if (response.IsSuccessStatusCode)
                {
                    return;
                }

                var isTransient = (int)response.StatusCode >= 500 ||
                                  response.StatusCode == HttpStatusCode.RequestTimeout ||
                                  response.StatusCode == HttpStatusCode.TooManyRequests;

                if (!isTransient || attempt == MaxAttempts)
                {
                    logger.LogError(
                        "Internal dispatch callback POST {Path} failed with HTTP {StatusCode} (attempt {Attempt}/{MaxAttempts}).",
                        path,
                        (int)response.StatusCode,
                        attempt,
                        MaxAttempts);
                    response.EnsureSuccessStatusCode();
                }

                logger.LogWarning(
                    "Transient HTTP {StatusCode} calling POST {Path} (attempt {Attempt}/{MaxAttempts}); retrying.",
                    (int)response.StatusCode,
                    path,
                    attempt,
                    MaxAttempts);
            }
            catch (HttpRequestException ex) when (attempt < MaxAttempts)
            {
                logger.LogWarning(
                    ex,
                    "Network error calling POST {Path} (attempt {Attempt}/{MaxAttempts}); retrying.",
                    path,
                    attempt,
                    MaxAttempts);
            }
            catch (TaskCanceledException ex) when (!ct.IsCancellationRequested && attempt < MaxAttempts)
            {
                logger.LogWarning(
                    ex,
                    "Timeout calling POST {Path} (attempt {Attempt}/{MaxAttempts}); retrying.",
                    path,
                    attempt,
                    MaxAttempts);
            }

            await Task.Delay(TimeSpan.FromMilliseconds(250 * attempt), ct);
        }
    }
}
