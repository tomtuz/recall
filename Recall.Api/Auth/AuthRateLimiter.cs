using System.Threading.RateLimiting;
using Recall.Api.Common;

namespace Recall.Api.Auth;

/// <summary>
/// The "auth" policy: register, login, refresh and logout share a fixed window per client IP.
/// Limits come from RateLimiting:* settings (Development raises them; tests can disable them).
/// </summary>
public static class AuthRateLimiter
{
    public const string Policy = "auth";

    public static IServiceCollection AddAuthRateLimiter(
        this IServiceCollection services,
        IConfiguration config
    )
    {
        var enabled = config.GetValue("RateLimiting:Enabled", true);
        var permitLimit = Math.Max(1, config.GetValue("RateLimiting:AuthPermitLimit", 30));
        var windowSeconds = Math.Max(1, config.GetValue("RateLimiting:AuthWindowSeconds", 60));

        return services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.OnRejected = async (context, token) =>
            {
                // Round up: a 0.4 s remainder must not tell the client to retry immediately.
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                    context.HttpContext.Response.Headers.RetryAfter = Math.Max(
                            1,
                            (int)Math.Ceiling(retryAfter.TotalSeconds)
                        )
                        .ToString();
                await context.HttpContext.Response.WriteAsJsonAsync(
                    new ErrorResponse([
                        new ErrorDetail("RATE_LIMITED", "Too many requests. Try again later."),
                    ]),
                    token
                );
            };
            options.AddPolicy(
                Policy,
                httpContext =>
                    enabled
                        ? RateLimitPartition.GetFixedWindowLimiter(
                            partitionKey: httpContext.Connection.RemoteIpAddress?.ToString()
                                ?? "unknown",
                            factory: _ => new FixedWindowRateLimiterOptions
                            {
                                PermitLimit = permitLimit,
                                Window = TimeSpan.FromSeconds(windowSeconds),
                                QueueLimit = 0,
                                AutoReplenishment = true,
                            }
                        )
                        : RateLimitPartition.GetNoLimiter("disabled")
            );
        });
    }
}
