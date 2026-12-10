using System.Text.Json.Serialization;
using AssistanceDispatch.Api.Endpoints;
using AssistanceDispatch.Api.Health;
using AssistanceDispatch.Api.Hubs;
using AssistanceDispatch.Api.Middleware;
using AssistanceDispatch.Api.OpenApi;
using AssistanceDispatch.Application;
using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Infrastructure;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

var port = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(port))
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
}

builder.Services.AddApiOpenApi();
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<DomainExceptionHandler>();
builder.Services.AddSignalR();
builder.Services.AddSingleton<IDispatchNotifier, SignalRDispatchNotifier>();

builder.Services.AddCors(options =>
{
    options.AddPolicy("Frontend", policy =>
    {
        var configuredOrigins = builder.Configuration["Frontend:Origins"];
        var frontendOrigins = (string.IsNullOrWhiteSpace(configuredOrigins) ? "http://localhost:3000" : configuredOrigins)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(origin => origin.TrimEnd('/'))
            .ToArray();

        policy
            .WithOrigins(frontendOrigins)
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});

builder.Services.AddHealthChecks()
    .AddCheck<PostgresHealthCheck>("postgres");

builder.Services.AddApplication();
var externalDispatchWorker = builder.Configuration.GetValue<bool>("DispatchWorker:External");
builder.Services.AddInfrastructure(builder.Configuration, enableDispatchWorkers: !externalDispatchWorker);

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
});

var app = builder.Build();

app.UseExceptionHandler();

if (app.Environment.IsDevelopment())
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

if (app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}

app.UseCors("Frontend");

app.MapHealthChecks("/health");
app.MapHub<DispatchHub>("/hubs/dispatch");
if (externalDispatchWorker)
{
    app.MapInternalDispatchEndpoints();
}
app.MapPricingEndpoints();
app.MapAssistanceRequestEndpoints();
app.MapProviderEndpoints();

app.Run();
