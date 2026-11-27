using Microsoft.AspNetCore.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Recall.Api.Common;

/// <summary>The REST contract promises the same JSON error envelope for every failure.</summary>
public static class ErrorEnvelopeMiddleware
{
    /// <summary>
    /// Sanitized error for unexpected failures: mapped exceptions become 4xx,
    /// everything else 500 with no stack trace.
    /// </summary>
    public static IApplicationBuilder UseExceptionEnvelope(this IApplicationBuilder app) =>
        app.UseExceptionHandler(errorApp =>
            errorApp.Run(async context =>
            {
                var exception = context.Features.Get<IExceptionHandlerFeature>()?.Error;
                // EF wraps database errors; a raw PostgresException can also surface directly.
                var sqlState = (
                    exception as PostgresException
                    ?? (exception as DbUpdateException)?.InnerException as PostgresException
                )?.SqlState;
                var (status, code, message) = (exception, sqlState) switch
                {
                    // Malformed request bodies / query values: client error, not a server fault.
                    (BadHttpRequestException bad, _) => (
                        bad.StatusCode,
                        "BAD_REQUEST",
                        "The request is invalid."
                    ),
                    (_, "23505") => (
                        StatusCodes.Status409Conflict,
                        "CONFLICT",
                        "A record with the same unique value already exists."
                    ),
                    // A child row appeared between the parent-empty check and the delete.
                    (_, "23503") => (
                        StatusCodes.Status409Conflict,
                        "CONFLICT",
                        "Related resources changed. Reload and try again."
                    ),
                    // The row was changed or deleted by someone else between load and save.
                    (DbUpdateConcurrencyException, _) => (
                        StatusCodes.Status409Conflict,
                        "CONFLICT",
                        "The resource changed or was deleted. Reload and try again."
                    ),
                    // Valid JSON containing NUL is rejected by PostgreSQL text columns.
                    (_, "22021") => (
                        StatusCodes.Status400BadRequest,
                        "VALIDATION_ERROR",
                        "Text contains a character the database cannot accept."
                    ),
                    _ => (
                        StatusCodes.Status500InternalServerError,
                        "SERVER_ERROR",
                        "An unexpected error occurred."
                    ),
                };
                context.Response.StatusCode = status;
                context.Response.ContentType = "application/json";
                await context.Response.WriteAsJsonAsync(
                    new ErrorResponse([new ErrorDetail(code, message)])
                );
            })
        );

    /// <summary>
    /// Routing and content negotiation can answer with an empty body (405, 415, an
    /// unknown route), so fill any bodiless 4xx/5xx that no endpoint handled.
    /// </summary>
    public static IApplicationBuilder UseBodilessErrorEnvelope(this IApplicationBuilder app) =>
        app.Use(
            async (context, next) =>
            {
                await next();
                if (
                    context.Response.StatusCode < 400
                    || context.Response.HasStarted
                    || context.Response.ContentLength is > 0
                    || !string.IsNullOrEmpty(context.Response.ContentType)
                )
                    return;

                var (code, message) = context.Response.StatusCode switch
                {
                    400 => ("BAD_REQUEST", "The request is invalid."),
                    401 => ("UNAUTHORIZED", "Authentication is required."),
                    403 => ("FORBIDDEN", "You are not allowed to perform this action."),
                    404 => ("NOT_FOUND", "The requested resource was not found."),
                    405 => (
                        "METHOD_NOT_ALLOWED",
                        "The HTTP method is not allowed for this resource."
                    ),
                    409 => ("CONFLICT", "The request conflicts with the current state."),
                    413 => ("PAYLOAD_TOO_LARGE", "The request body is too large."),
                    415 => ("UNSUPPORTED_MEDIA_TYPE", "Content-Type must be application/json."),
                    >= 500 => ("SERVER_ERROR", "An unexpected error occurred."),
                    _ => ("REQUEST_ERROR", "The request could not be processed."),
                };
                context.Response.ContentLength = null;
                context.Response.ContentType = "application/json";
                if (
                    context.Response.StatusCode == StatusCodes.Status401Unauthorized
                    && !context.Response.Headers.ContainsKey("WWW-Authenticate")
                )
                    context.Response.Headers.WWWAuthenticate = "Bearer";
                await context.Response.WriteAsJsonAsync(
                    new ErrorResponse([new ErrorDetail(code, message)])
                );
            }
        );
}
