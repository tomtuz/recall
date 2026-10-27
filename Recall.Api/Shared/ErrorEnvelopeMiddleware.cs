using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;

namespace Recall.Api;

/// <summary>
/// Routing and content negotiation can answer with an empty body (405, 415, an
/// unknown route). The REST contract promises the same error envelope for every
/// failure, so fill any bodiless 4xx/5xx that no endpoint handled.
/// </summary>
public static class ErrorEnvelopeMiddleware
{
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
