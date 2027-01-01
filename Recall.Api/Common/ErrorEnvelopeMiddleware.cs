using System.Text.Json;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Recall.Api.Common;

public static class ErrorEnvelopeMiddleware
{
    /// <summary>Sanitized error for unexpected failures: mapped exceptions become 4xx,
    /// everything else 500 with no stack trace.</summary>
    public static IApplicationBuilder UseExceptionEnvelope(this IApplicationBuilder app) =>
        app.UseExceptionHandler(errorApp =>
            errorApp.Run(async context =>
            {
                var exception = context.Features.Get<IExceptionHandlerFeature>()?.Error;
                // The client went away and the request was cancelled: nobody reads a response.
                if (
                    exception is OperationCanceledException
                    && context.RequestAborted.IsCancellationRequested
                )
                    return;
                var (status, code, message) = exception switch
                {
                    BadHttpRequestException
                    {
                        InnerException: InputLimits.RefusedTextException refused
                    } => (
                        StatusCodes.Status400BadRequest,
                        "VALIDATION_ERROR",
                        $"The text at {refused.Path} is too long or contains an invisible control character."
                    ),
                    // Malformed request bodies / query values: client error, not a server fault.
                    BadHttpRequestException { InnerException: JsonException { Path: { } path } } =>
                        (
                            StatusCodes.Status400BadRequest,
                            "BAD_REQUEST",
                            $"The JSON body is invalid at {path}."
                        ),
                    BadHttpRequestException { StatusCode: StatusCodes.Status413PayloadTooLarge } =>
                        (
                            StatusCodes.Status413PayloadTooLarge,
                            "PAYLOAD_TOO_LARGE",
                            "The request body is too large."
                        ),
                    BadHttpRequestException bad => (
                        bad.StatusCode,
                        "BAD_REQUEST",
                        "The request is invalid."
                    ),
                    DbUpdateException { InnerException: PostgresException { SqlState: "23505" } } =>
                        (
                            StatusCodes.Status409Conflict,
                            "CONFLICT",
                            "A record with the same unique value already exists."
                        ),
                    PostgresException { SqlState: "23505" } => (
                        StatusCodes.Status409Conflict,
                        "CONFLICT",
                        "A record with the same unique value already exists."
                    ),
                    // A child row appeared between the parent-empty check and the delete.
                    // Or a course was made private while it was being promoted.
                    DbUpdateException
                    {
                        InnerException: PostgresException { SqlState: "23503" }
                            or PostgresException { ConstraintName: "CK_Courses_PromotedIsPublic" }
                    } => (
                        StatusCodes.Status409Conflict,
                        "CONFLICT",
                        "Related resources changed. Reload and try again."
                    ),
                    PostgresException { SqlState: "23503" } => (
                        StatusCodes.Status409Conflict,
                        "CONFLICT",
                        "Related resources changed. Reload and try again."
                    ),
                    // The row was changed or deleted by someone else between load and save.
                    DbUpdateConcurrencyException => (
                        StatusCodes.Status409Conflict,
                        "CONFLICT",
                        "The resource changed or was deleted. Reload and try again."
                    ),
                    // Valid JSON containing NUL is rejected by PostgreSQL text columns.
                    DbUpdateException { InnerException: PostgresException { SqlState: "22021" } } =>
                        (
                            StatusCodes.Status400BadRequest,
                            "VALIDATION_ERROR",
                            "Text contains a character the database cannot accept."
                        ),
                    PostgresException { SqlState: "22021" } => (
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
                await ApiErrors.WriteAsync(context, status, code, message);
            })
        );

    /// <summary>Bodyless framework errors under /api (unknown route 404, wrong method 405) get
    /// the same JSON error envelope; a person at a wrong address gets a page.</summary>
    public static IApplicationBuilder UseBodilessErrorEnvelope(this IApplicationBuilder app) =>
        app.UseStatusCodePages(async statusContext =>
        {
            var http = statusContext.HttpContext;
            if (!http.Request.Path.StartsWithSegments("/api"))
            {
                if (NotFoundPage.Fits(http))
                    await NotFoundPage.WriteAsync(http);
                return;
            }
            var status = http.Response.StatusCode;
            var (code, message) = status switch
            {
                StatusCodes.Status404NotFound => (
                    "NOT_FOUND",
                    "No API resource matches this path."
                ),
                StatusCodes.Status405MethodNotAllowed => (
                    "METHOD_NOT_ALLOWED",
                    "This API path does not support the HTTP method."
                ),
                StatusCodes.Status413PayloadTooLarge => (
                    "PAYLOAD_TOO_LARGE",
                    "The request body is too large."
                ),
                StatusCodes.Status415UnsupportedMediaType => (
                    "UNSUPPORTED_MEDIA_TYPE",
                    "Content-Type must be application/json."
                ),
                _ => ("HTTP_" + status, ReasonPhrases.GetReasonPhrase(status)),
            };
            await ApiErrors.WriteAsync(http, status, code, message);
        });
}
