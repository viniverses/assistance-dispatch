using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using AssistanceDispatch.Api.Endpoints;
using AssistanceDispatch.Api.Health;
using AssistanceDispatch.Api.Hubs;
using AssistanceDispatch.Api.Middleware;
using AssistanceDispatch.Api.OpenApi;
using AssistanceDispatch.Application;
using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Infrastructure;
using AssistanceDispatch.Infrastructure.Persistence;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

var port = Environment.GetEnvironmentVariable("PORT");
var httpPorts = Environment.GetEnvironmentVariable("ASPNETCORE_HTTP_PORTS");
if (!string.IsNullOrWhiteSpace(port) && string.IsNullOrWhiteSpace(httpPorts))
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
}

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
});

builder.Services.AddApiOpenApi();
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<DomainExceptionHandler>();
builder.Services.AddSignalR()
    .AddJsonProtocol(options =>
    {
        options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    });
builder.Services.AddSingleton<IDispatchNotifier, SignalRDispatchNotifier>();

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(httpContext =>
    {
        var key = httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        return RateLimitPartition.GetFixedWindowLimiter(key, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = builder.Configuration.GetValue("RateLimiting:PermitLimitPerMinute", 240),
            Window = TimeSpan.FromMinutes(1),
            QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
            QueueLimit = 0
        });
    });
});

builder.Services.AddCors(options =>
{
    options.AddPolicy("Frontend", policy =>
    {
        var configuredOrigins = builder.Configuration["Frontend:Origins"];
        var frontendOrigins = (string.IsNullOrWhiteSpace(configuredOrigins) ? "http://localhost:3000,http://localhost:3001" : configuredOrigins)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(origin => origin.TrimEnd('/'))
            .Where(origin => !string.Equals(origin, "*", StringComparison.Ordinal))
            .ToArray();

        if (frontendOrigins.Length == 0)
        {
            throw new InvalidOperationException("Frontend:Origins must specify explicit origins when AllowCredentials is enabled.");
        }

        policy
            .WithOrigins(frontendOrigins)
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});

builder.Services.AddHealthChecks()
    .AddCheck<PostgresHealthCheck>("postgres", tags: ["ready"]);

builder.Services.AddApplication();
var externalDispatchWorker = builder.Configuration.GetValue<bool>("DispatchWorker:External");
builder.Services.AddInfrastructure(builder.Configuration, enableDispatchWorkers: !externalDispatchWorker);

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
});

var app = builder.Build();

if (externalDispatchWorker && string.IsNullOrWhiteSpace(app.Configuration["DispatchWorker:Token"]))
{
    app.Logger.LogWarning(
        "DispatchWorker:External is enabled, but DispatchWorker:Token is not configured. All internal dispatch callbacks will be rejected with 401.");
}

app.UseForwardedHeaders();
app.UseExceptionHandler();

if (app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}
else
{
    app.UseHsts();
}

app.UseCors("Frontend");
app.UseRateLimiter();

if (app.Configuration.GetValue("OpenApi:Enabled", true))
{
    app.MapOpenApi();
    app.MapScalarApiReference(options =>
    {
        options
            .WithTitle("Assistance Dispatch API")
            .WithTheme(ScalarTheme.Default)
            .WithDefaultHttpClient(ScalarTarget.CSharp, ScalarClient.HttpClient);
    });
}

app.MapHealthChecks("/health");
app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false });
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = check => check.Tags.Contains("ready") });

app.MapHub<DispatchHub>("/hubs/dispatch");
if (externalDispatchWorker)
{
    app.MapInternalDispatchEndpoints();
}
app.MapPricingEndpoints();
app.MapAssistanceRequestEndpoints();
app.MapProviderEndpoints();

if (!EF.IsDesignTime && app.Configuration.GetValue("Database:AutoMigrate", true))
{
    await using var scope = app.Services.CreateAsyncScope();
    var dbContext = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await dbContext.Database.MigrateAsync();
}

app.Run();
