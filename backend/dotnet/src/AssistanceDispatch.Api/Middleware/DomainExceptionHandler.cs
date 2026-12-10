using AssistanceDispatch.Domain.Exceptions;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AssistanceDispatch.Api.Middleware;

internal sealed class DomainExceptionHandler(
    IProblemDetailsService problemDetailsService,
    ILogger<DomainExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(
        HttpContext httpContext,
        Exception exception,
        CancellationToken cancellationToken)
    {
        var mapped = exception switch
        {
            NotFoundException notFound => (
                Status: StatusCodes.Status404NotFound,
                Title: "Resource not found",
                Detail: notFound.Message),
            ForbiddenException forbidden => (
                Status: StatusCodes.Status403Forbidden,
                Title: "Action forbidden",
                Detail: forbidden.Message),
            ConflictException conflict => (
                Status: StatusCodes.Status409Conflict,
                Title: "Resource conflict",
                Detail: conflict.Message),
            DbUpdateConcurrencyException => (
                Status: StatusCodes.Status409Conflict,
                Title: "Concurrency conflict",
                Detail: "The resource was modified concurrently. Please retry the operation."),
            DomainException domain => (
                Status: StatusCodes.Status422UnprocessableEntity,
                Title: "Domain rule violation",
                Detail: domain.Message),
            _ => default
        };

        if (mapped.Status == 0)
        {
            return false;
        }

        logger.LogWarning(
            exception,
            "Handled {ExceptionType} ({StatusCode}) on {Method} {Path}: {Detail}",
            exception.GetType().Name,
            mapped.Status,
            httpContext.Request.Method,
            httpContext.Request.Path,
            mapped.Detail);

        httpContext.Response.StatusCode = mapped.Status;

        return await problemDetailsService.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = httpContext,
            Exception = exception,
            ProblemDetails = new ProblemDetails
            {
                Status = mapped.Status,
                Title = mapped.Title,
                Detail = mapped.Detail,
                Instance = httpContext.Request.Path
            }
        });
    }
}
