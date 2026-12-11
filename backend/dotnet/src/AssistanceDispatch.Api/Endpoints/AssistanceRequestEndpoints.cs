using System.ComponentModel;
using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.UseCases.Requests;
using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using Microsoft.AspNetCore.Mvc;

namespace AssistanceDispatch.Api.Endpoints;

internal sealed record AcceptRequestBody(
    [property: Description("Unique identifier of the provider accepting the request.")]
    Guid ProviderId,
    [property: Description("Optional estimated arrival time at pick-up in minutes (1 to 180).")]
    int? EstimatedArrivalMinutes = null);

internal sealed record DeclineRequestBody(
    [property: Description("Unique identifier of the provider declining the offer.")]
    Guid ProviderId);

internal sealed record StartServiceBody(
    [property: Description("Unique identifier of the assigned provider starting the service.")]
    Guid ProviderId);

internal sealed record CompleteServiceBody(
    [property: Description("Unique identifier of the assigned provider completing the service.")]
    Guid ProviderId,
    [property: Description("Actual distance traveled in kilometers used to calculate the final price.")]
    decimal ActualDistanceKilometers);

internal sealed record CancelRequestBody(
    [property: Description("Optional reason explaining why the request was cancelled.")]
    string? Reason);

internal sealed record AssistanceRequestResponse(
    Guid Id,
    Guid InsuredId,
    ServiceType ServiceType,
    AssistanceRequestStatus Status,
    double OriginLatitude,
    double OriginLongitude,
    string? OriginAddress,
    double? DestinationLatitude,
    double? DestinationLongitude,
    string? DestinationAddress,
    string? VehiclePlate,
    string? VehicleModel,
    string? VehicleColor,
    decimal EstimatedAmount,
    decimal? FinalAmount,
    string Currency,
    Guid? AcceptedProviderId,
    int? EstimatedArrivalMinutes,
    DateTimeOffset? EstimatedArrivalAt,
    DateTimeOffset CreatedAt,
    DateTimeOffset? AcceptedAt,
    DateTimeOffset? StartedAt,
    DateTimeOffset? CompletedAt,
    DateTimeOffset? CancelledAt,
    string? CancellationReason)
{
    public static AssistanceRequestResponse FromEntity(AssistanceRequest request) => new(
        request.Id,
        request.InsuredId,
        request.ServiceType,
        request.Status,
        request.Origin.Latitude,
        request.Origin.Longitude,
        request.OriginAddress,
        request.Destination?.Latitude,
        request.Destination?.Longitude,
        request.DestinationAddress,
        request.Vehicle?.Plate,
        request.Vehicle?.Model,
        request.Vehicle?.Color,
        request.EstimatedPrice.Amount,
        request.FinalPrice?.Amount,
        request.EstimatedPrice.Currency,
        request.AcceptedProviderId,
        request.EstimatedArrivalMinutes,
        request.EstimatedArrivalAt,
        request.CreatedAt,
        request.AcceptedAt,
        request.StartedAt,
        request.CompletedAt,
        request.CancelledAt,
        request.CancellationReason);
}

internal static class AssistanceRequestEndpoints
{
    public static IEndpointRouteBuilder MapAssistanceRequestEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/requests").WithTags("Assistance Requests");

        group.MapPost("/", async (
            CreateAssistanceRequestCommand command,
            CreateAssistanceRequestUseCase useCase,
            CancellationToken ct) =>
        {
            var result = await useCase.ExecuteAsync(command, ct);
            return Results.Created($"/api/requests/{result.RequestId}", result);
        })
        .WithName("CreateAssistanceRequest")
        .WithSummary("Create and confirm an assistance request")
        .WithDescription(
            "Creates a new assistance request, calculates the estimated price, and transitions it to Searching status. " +
            "Taxi requires a destination; TowTruck and Flatbed require vehicle information.")
        .Produces<CreateAssistanceRequestResult>(StatusCodes.Status201Created)
        .Produces<ProblemDetails>(StatusCodes.Status422UnprocessableEntity);

        group.MapGet("/{id:guid}", async (
            [Description("Unique identifier of the assistance request.")] Guid id,
            IAssistanceRequestRepository repository,
            CancellationToken ct) =>
        {
            var request = await repository.GetByIdNoTrackingAsync(id, ct);
            return request is null
                ? Results.NotFound()
                : Results.Ok(AssistanceRequestResponse.FromEntity(request));
        })
        .WithName("GetAssistanceRequestById")
        .WithSummary("Get assistance request details")
        .WithDescription("Returns full details and current status of a single assistance request.")
        .Produces<AssistanceRequestResponse>(StatusCodes.Status200OK)
        .Produces(StatusCodes.Status404NotFound);

        group.MapGet("/", async (
            [Description("Optional status filter (e.g., Searching, Accepted, NoProviderFound).")] AssistanceRequestStatus? status,
            [Description("Optional number of records to skip for pagination.")] int? skip,
            [Description("Optional maximum number of records to return (1-500, default 200).")] int? take,
            IAssistanceRequestRepository repository,
            CancellationToken ct) =>
        {
            var requests = await repository.ListByStatusAsync(status, skip, take, ct);
            return Results.Ok(requests.Select(AssistanceRequestResponse.FromEntity));
        })
        .WithName("ListAssistanceRequests")
        .WithSummary("List assistance requests")
        .WithDescription("Lists assistance requests ordered by creation date descending, optionally filtered by status.")
        .Produces<IEnumerable<AssistanceRequestResponse>>(StatusCodes.Status200OK);

        group.MapPost("/{id:guid}/accept", async (
            [Description("Unique identifier of the assistance request to accept.")] Guid id,
            AcceptRequestBody body,
            AcceptAssistanceRequestUseCase useCase,
            CancellationToken ct) =>
        {
            var result = await useCase.ExecuteAsync(
                new AcceptAssistanceRequestCommand(id, body.ProviderId, body.EstimatedArrivalMinutes),
                ct);

            return result.Accepted
                ? Results.Ok(result)
                : Results.Problem(
                    title: "Offer no longer available",
                    detail: result.Message,
                    statusCode: StatusCodes.Status409Conflict);
        })
        .WithName("AcceptAssistanceRequest")
        .WithSummary("Atomically accept an assistance request")
        .WithDescription(
            "Attempts to assign the request to the provider using an atomic database update. " +
            "Only one provider can succeed while the request is in Searching status; concurrent attempts receive 409 Conflict.")
        .Produces<AcceptAssistanceRequestResult>(StatusCodes.Status200OK)
        .Produces<ProblemDetails>(StatusCodes.Status404NotFound)
        .Produces<ProblemDetails>(StatusCodes.Status409Conflict)
        .Produces<ProblemDetails>(StatusCodes.Status422UnprocessableEntity);

        group.MapPost("/{id:guid}/decline", async (
            [Description("Unique identifier of the assistance request.")] Guid id,
            DeclineRequestBody body,
            DeclineOfferUseCase useCase,
            CancellationToken ct) =>
        {
            await useCase.ExecuteAsync(new DeclineOfferCommand(id, body.ProviderId), ct);
            return Results.NoContent();
        })
        .WithName("DeclineAssistanceRequestOffer")
        .WithSummary("Decline a dispatch offer")
        .WithDescription(
            "Explicitly declines an offer for the given provider while keeping the request available to other eligible providers in the current round.")
        .Produces(StatusCodes.Status204NoContent)
        .Produces<ProblemDetails>(StatusCodes.Status404NotFound)
        .Produces<ProblemDetails>(StatusCodes.Status422UnprocessableEntity);

        group.MapPost("/{id:guid}/start", async (
            [Description("Unique identifier of the assistance request.")] Guid id,
            StartServiceBody body,
            StartServiceUseCase useCase,
            CancellationToken ct) =>
        {
            await useCase.ExecuteAsync(new StartServiceCommand(id, body.ProviderId), ct);
            return Results.NoContent();
        })
        .WithName("StartAssistanceService")
        .WithSummary("Start service execution")
        .WithDescription(
            "Transitions an Accepted request to InProgress when the assigned provider arrives on site, cancelling the arrival timeout.")
        .Produces(StatusCodes.Status204NoContent)
        .Produces<ProblemDetails>(StatusCodes.Status403Forbidden)
        .Produces<ProblemDetails>(StatusCodes.Status404NotFound)
        .Produces<ProblemDetails>(StatusCodes.Status409Conflict)
        .Produces<ProblemDetails>(StatusCodes.Status422UnprocessableEntity);

        group.MapPost("/{id:guid}/complete", async (
            [Description("Unique identifier of the assistance request.")] Guid id,
            CompleteServiceBody body,
            CompleteServiceUseCase useCase,
            CancellationToken ct) =>
        {
            var result = await useCase.ExecuteAsync(
                new CompleteServiceCommand(id, body.ProviderId, body.ActualDistanceKilometers),
                ct);
            return Results.Ok(result);
        })
        .WithName("CompleteAssistanceService")
        .WithSummary("Complete service execution and calculate final price")
        .WithDescription(
            "Transitions an InProgress request to Completed, computes the final price from actual distance, and releases the provider.")
        .Produces<CompleteServiceResult>(StatusCodes.Status200OK)
        .Produces<ProblemDetails>(StatusCodes.Status403Forbidden)
        .Produces<ProblemDetails>(StatusCodes.Status404NotFound)
        .Produces<ProblemDetails>(StatusCodes.Status409Conflict)
        .Produces<ProblemDetails>(StatusCodes.Status422UnprocessableEntity);

        group.MapPost("/{id:guid}/cancel", async (
            [Description("Unique identifier of the assistance request to cancel.")] Guid id,
            CancelRequestBody? body,
            CancelAssistanceRequestUseCase useCase,
            CancellationToken ct) =>
        {
            await useCase.ExecuteAsync(new CancelAssistanceRequestCommand(id, body?.Reason), ct);
            return Results.NoContent();
        })
        .WithName("CancelAssistanceRequest")
        .WithSummary("Cancel an assistance request")
        .WithDescription(
            "Cancels an assistance request in Searching, Accepted, or NoProviderFound status and releases any assigned provider.")
        .Produces(StatusCodes.Status204NoContent)
        .Produces<ProblemDetails>(StatusCodes.Status404NotFound)
        .Produces<ProblemDetails>(StatusCodes.Status409Conflict)
        .Produces<ProblemDetails>(StatusCodes.Status422UnprocessableEntity);

        group.MapPost("/{id:guid}/reopen-search", async (
            [Description("Unique identifier of the assistance request to reopen search for.")] Guid id,
            ReopenSearchUseCase useCase,
            CancellationToken ct) =>
        {
            await useCase.ExecuteAsync(new ReopenSearchCommand(id), ct);
            return Results.NoContent();
        })
        .WithName("ReopenAssistanceRequestSearch")
        .WithSummary("Force a new dispatch search round (operator action)")
        .WithDescription(
            "Transitions a request from NoProviderFound or Accepted back to Searching, releases any previously assigned provider, and restarts expanding-radius dispatch rounds.")
        .Produces(StatusCodes.Status204NoContent)
        .Produces<ProblemDetails>(StatusCodes.Status404NotFound)
        .Produces<ProblemDetails>(StatusCodes.Status409Conflict)
        .Produces<ProblemDetails>(StatusCodes.Status422UnprocessableEntity);

        return app;
    }
}
