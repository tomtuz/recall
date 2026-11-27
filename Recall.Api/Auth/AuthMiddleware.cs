using Recall.Api.Common;

namespace Recall.Api.Auth;

public static class AuthMiddleware
{
    /// <summary>
    /// RFC 9110: every 401 carries a WWW-Authenticate challenge. Handlers return the
    /// JSON error envelope themselves, so the header is added on the way out.
    /// </summary>
    public static IApplicationBuilder UseBearerChallenge(this IApplicationBuilder app) =>
        app.Use(
            async (context, next) =>
            {
                context.Response.OnStarting(() =>
                {
                    if (
                        context.Response.StatusCode == StatusCodes.Status401Unauthorized
                        && !context.Response.Headers.ContainsKey("WWW-Authenticate")
                    )
                    {
                        var presentedToken = context
                            .Request.Headers.Authorization.ToString()
                            .StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase);
                        context.Response.Headers.WWWAuthenticate =
                            presentedToken && context.User.UserId() is null
                                ? "Bearer error=\"invalid_token\""
                                : "Bearer";
                    }
                    return Task.CompletedTask;
                });
                await next();
            }
        );

    /// <summary>
    /// CORS restricts response *reading*; it cannot stop a simple cross-site POST from
    /// executing. Refresh rotation is a bodyless cookie POST, so browser-originated auth
    /// requests from untrusted origins get 403. Originless clients (Postman, curl, the smoke
    /// suite), same-origin requests (Origin matches the public Host, which a same-origin
    /// reverse proxy preserves) and the allowed SPA origins pass.
    /// </summary>
    public static IApplicationBuilder UseAuthOriginGate(
        this IApplicationBuilder app,
        string[] allowedOrigins
    ) =>
        app.Use(
            async (context, next) =>
            {
                // Method + prefix match (case-insensitive, trailing-slash tolerant): route
                // matching accepts variants like /auth/REFRESH/ that a suffix check misses.
                if (
                    HttpMethods.IsPost(context.Request.Method)
                    && context.Request.Path.StartsWithSegments(
                        "/api/v1/auth",
                        StringComparison.OrdinalIgnoreCase
                    )
                )
                {
                    context.Response.Headers.CacheControl = "no-store";
                    var origin = context.Request.Headers.Origin.ToString();
                    if (
                        origin.Length > 0
                        && !IsSameOrigin(context.Request, origin)
                        && !allowedOrigins.Contains(origin, StringComparer.Ordinal)
                    )
                    {
                        context.Response.StatusCode = StatusCodes.Status403Forbidden;
                        context.Response.ContentType = "application/json";
                        await context.Response.WriteAsJsonAsync(
                            new ErrorResponse([
                                new ErrorDetail(
                                    "FORBIDDEN_ORIGIN",
                                    "Cross-site request origin is not allowed."
                                ),
                            ])
                        );
                        return;
                    }
                }
                await next();
            }
        );

    private static bool IsSameOrigin(HttpRequest request, string origin)
    {
        var forwardedProto = request.Headers["X-Forwarded-Proto"].ToString();
        var publicScheme =
            forwardedProto.Length > 0 ? forwardedProto.Split(',')[0].Trim() : request.Scheme;
        return Uri.TryCreate(origin, UriKind.Absolute, out var originUri)
            && string.Equals(originUri.Scheme, publicScheme, StringComparison.OrdinalIgnoreCase)
            && string.Equals(
                originUri.Authority,
                request.Host.Value,
                StringComparison.OrdinalIgnoreCase
            );
    }
}
