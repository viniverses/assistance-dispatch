using System.ComponentModel;
using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.UseCases.Providers;
using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Infrastructure.Messaging;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace AssistanceDispatch.Api.Endpoints;

internal sealed record UpdateAvailabilityBody(
    [property: Description("Whether the provider is available to receive dispatch offers.")]
    bool IsAvailable);

internal sealed record UpdateLocationBody(
    [property: Description("Latitude in decimal degrees (-90 to 90).")]
    double Latitude,
    [property: Description("Longitude in decimal degrees (-180 to 180).")]
    double Longitude);

internal sealed record ProviderResponse(
    Guid Id,
    string Name,
    string? PhoneNumber,
    bool IsAvailable,
    Guid? ActiveRequestId,
    double? LastLatitude,
    double? LastLongitude,
    DateTimeOffset? LocationUpdatedAt,
    IReadOnlyCollection<ServiceType> SupportedServices)
{
    public static ProviderResponse FromEntity(Provider provider) => new(
        provider.Id,
        provider.Name,
        provider.PhoneNumber,
        provider.IsAvailable,
        provider.ActiveRequestId,
        provider.LastLocation?.Latitude,
        provider.LastLocation?.Longitude,
        provider.LocationUpdatedAt,
        provider.SupportedServices);
}

internal static class ProviderEndpoints
{
    public static IEndpointRouteBuilder MapProviderEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/providers").WithTags("Providers");

        group.MapPost("/", async (
            RegisterProviderCommand command,
            RegisterProviderUseCase useCase,
            CancellationToken ct) =>
        {
            var result = await useCase.ExecuteAsync(command, ct);
            return Results.Created($"/api/providers/{result.ProviderId}", result);
        })
        .WithName("RegisterProvider")
        .WithSummary("Register a new service provider")
        .WithDescription("Registers a provider with one or more supported service types. New providers start offline.")
        .Produces<RegisterProviderResult>(StatusCodes.Status201Created)
        .Produces<ProblemDetails>(StatusCodes.Status422UnprocessableEntity);

        group.MapGet("/", async (
            [Description("Optional number of records to skip for pagination.")] int? skip,
            [Description("Optional maximum number of records to return (1-500, default 200).")] int? take,
            IProviderRepository repository,
            IOptions<DispatchOptions> dispatchOptions,
            TimeProvider timeProvider,
            CancellationToken ct) =>
        {
            var cutoff = timeProvider.GetUtcNow().AddMinutes(-dispatchOptions.Value.MaxLocationAgeMinutes);
            var providers = await repository.ListOnlineWithLocationAsync(cutoff, skip, take, ct);
            return Results.Ok(providers.Select(ProviderResponse.FromEntity));
        })
        .WithName("ListOnlineProviders")
        .WithSummary("List online providers with recent GPS location")
        .WithDescription("Returns available providers with recently updated GPS coordinates for live map display.")
        .Produces<IEnumerable<ProviderResponse>>(StatusCodes.Status200OK);

        group.MapGet("/{id:guid}", async (
            [Description("Unique identifier of the provider.")] Guid id,
            IProviderRepository repository,
            CancellationToken ct) =>
        {
            var provider = await repository.GetByIdNoTrackingAsync(id, ct);
            return provider is null
                ? Results.NotFound()
                : Results.Ok(ProviderResponse.FromEntity(provider));
        })
        .WithName("GetProviderById")
        .WithSummary("Get provider details")
        .WithDescription("Returns provider profile, availability, last known GPS location, and supported services.")
        .Produces<ProviderResponse>(StatusCodes.Status200OK)
        .Produces(StatusCodes.Status404NotFound);

        group.MapPatch("/{id:guid}/availability", async (
            [Description("Unique identifier of the provider.")] Guid id,
            UpdateAvailabilityBody body,
            UpdateProviderAvailabilityUseCase useCase,
            CancellationToken ct) =>
        {
            await useCase.ExecuteAsync(new UpdateProviderAvailabilityCommand(id, body.IsAvailable), ct);
            return Results.NoContent();
        })
        .WithName("UpdateProviderAvailability")
        .WithSummary("Toggle provider availability")
        .WithDescription("Marks a provider as available or unavailable to receive new dispatch offers.")
        .Produces(StatusCodes.Status204NoContent)
        .Produces<ProblemDetails>(StatusCodes.Status404NotFound)
        .Produces<ProblemDetails>(StatusCodes.Status422UnprocessableEntity);

        group.MapPut("/{id:guid}/location", async (
            [Description("Unique identifier of the provider.")] Guid id,
            UpdateLocationBody body,
            UpdateProviderLocationUseCase useCase,
            CancellationToken ct) =>
        {
            await useCase.ExecuteAsync(new UpdateProviderLocationCommand(id, body.Latitude, body.Longitude), ct);
            return Results.NoContent();
        })
        .WithName("UpdateProviderLocation")
        .WithSummary("Update provider GPS location")
        .WithDescription(
            "Updates the provider's latest GPS coordinates and freshness timestamp. Allowed only while available or on an active request.")
        .Produces(StatusCodes.Status204NoContent)
        .Produces<ProblemDetails>(StatusCodes.Status404NotFound)
        .Produces<ProblemDetails>(StatusCodes.Status422UnprocessableEntity);

        return app;
    }
}
