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

builder.Services.AddApiOpenApi();
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<DomainExceptionHandler>();
builder.Services.AddSignalR();
builder.Services.AddSingleton<IDispatchNotifier, SignalRDispatchNotifier>();

builder.Services.AddCors(options =>
{
    options.AddPolicy("Frontend", policy =>
    {
        policy
            .WithOrigins("http://localhost:3000")
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});

builder.Services.AddHealthChecks()
    .AddCheck<PostgresHealthCheck>("postgres");

builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);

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

app.UseHttpsRedirection();
app.UseCors("Frontend");

app.MapHealthChecks("/health");
app.MapHub<DispatchHub>("/hubs/dispatch");
app.MapPricingEndpoints();
app.MapAssistanceRequestEndpoints();
app.MapProviderEndpoints();

app.Run();
