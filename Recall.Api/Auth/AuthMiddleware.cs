using Recall.Api.Common;
using Recall.Api.Faults;

namespace Recall.Api.Auth;

public static class AuthMiddleware
{
    /// <summary>RFC 9110: every 401 carries a challenge; RFC 6750 adds error="invalid_token"
    /// when a bearer was sent but rejected (bad signature, expired, ended session).</summary>
    public static IApplicationBuilder UseBearerChallenge(this IApplicationBuilder app) =>
        app.Use(
            (context, next) =>
            {
                context.Response.OnStarting(() =>
                {
                    if (
                        context.Response.StatusCode == StatusCodes.Status401Unauthorized
                        && !context.Response.Headers.ContainsKey("WWW-Authenticate")
                    )
                    {
                        var sentBearer = context
                            .Request.Headers.Authorization.ToString()
                            .StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase);
                        context.Response.Headers.WWWAuthenticate =
                            sentBearer && context.User.Identity?.IsAuthenticated != true
                                ? "Bearer error=\"invalid_token\""
                                : "Bearer";
                    }
                    return Task.CompletedTask;
                });
                return next(context);
            }
        );

    // CORS restricts response *reading*, it cannot stop a simple cross-site POST from executing.
    // Refresh rotation is a bodyless cookie POST, so auth requests of a browser from an unknown
    // origin get 403. Clients without an Origin (Postman, curl, the smoke test), the public Host
    // itself (Caddy passes it on) and the allowed SPA origins pass.
    public static IApplicationBuilder UseAuthOriginGate(
        this IApplicationBuilder app,
        string[] allowedOrigins
    ) =>
        app.Use(
            async (context, next) =>
            {
                var path = context.Request.Path;
                var isAuthPath = path.StartsWithSegments(
                    "/api/v1/auth",
                    StringComparison.OrdinalIgnoreCase
                );
                // Answers may carry tokens, 2FA state, private courses or pictures.
                if (path.StartsWithSegments("/api"))
                    context.Response.Headers.CacheControl = "no-store";
                // Method + prefix match (case-insensitive, trailing-slash tolerant): route
                // matching accepts variants like /auth/REFRESH/ that a suffix check misses.
                if (
                    HttpMethods.IsPost(context.Request.Method)
                    && (
                        isAuthPath
                        || path.StartsWithSegments(
                            FaultReports.Path,
                            StringComparison.OrdinalIgnoreCase
                        )
                    )
                )
                {
                    var origin = context.Request.Headers.Origin.ToString();
                    var isSameOrigin =
                        Uri.TryCreate(origin, UriKind.Absolute, out var originUri)
                        && string.Equals(
                            originUri.Scheme,
                            context.Request.Scheme,
                            StringComparison.OrdinalIgnoreCase
                        )
                        && string.Equals(
                            originUri.Authority,
                            context.Request.Host.Value,
                            StringComparison.OrdinalIgnoreCase
                        );
                    if (
                        origin.Length > 0
                        && !isSameOrigin
                        && !allowedOrigins.Contains(origin, StringComparer.Ordinal)
                    )
                    {
                        await ApiErrors.WriteAsync(
                            context,
                            StatusCodes.Status403Forbidden,
                            "FORBIDDEN_ORIGIN",
                            "Cross-site request origin is not allowed."
                        );
                        return;
                    }
                }
                await next();
            }
        );
}
