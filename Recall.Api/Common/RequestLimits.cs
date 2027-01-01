using System.Net;
using System.Net.Sockets;
using System.Threading.RateLimiting;
using Recall.Api.Auth;

namespace Recall.Api.Common;

/// <summary>
/// What one address may ask, counted before anybody is signed in. A whole school can share one, so
/// this is only the ceiling; <see cref="AccountLimits"/> then counts each account, and everybody
/// without one, more strictly. Pictures have a budget of their own because a page asks for many.
/// </summary>
public static class RequestLimits
{
    public static PartitionedRateLimiter<HttpContext> ForAddress(
        IConfiguration settings,
        bool enabled
    ) =>
        PartitionedRateLimiter.Create<HttpContext, string>(http =>
        {
            var path = http.Request.Path;
            if (!enabled)
                return RateLimitPartition.GetNoLimiter("");
            var address = AddressOf(http);
            if (path.StartsWithSegments("/health"))
                return Bucket(settings, "Health", address, 30, 1);
            if (!path.StartsWithSegments("/api"))
                return RateLimitPartition.GetNoLimiter("");
            return IsPicture(http.Request)
                ? Bucket(settings, "Media", address, 1200, 20)
                : Bucket(settings, "Address", address, 1500, 50);
        });

    /// <summary>A picture is asked for without the access token, so it counts for the address
    /// alone.</summary>
    public static bool IsPicture(HttpRequest request) =>
        HttpMethods.IsGet(request.Method) && request.Path.StartsWithSegments("/api/v1/media");

    /// <summary><paramref name="burst"/> requests at once, then <paramref name="perSecond"/>; a
    /// setting can change both.</summary>
    public static RateLimitPartition<string> Bucket(
        IConfiguration settings,
        string name,
        string whose,
        int burst,
        int perSecond
    ) =>
        RateLimitPartition.GetTokenBucketLimiter(
            $"{name} {whose}",
            _ => new TokenBucketRateLimiterOptions
            {
                TokenLimit = Math.Max(1, settings.GetValue($"RateLimiting:{name}Burst", burst)),
                TokensPerPeriod = Math.Max(
                    1,
                    settings.GetValue($"RateLimiting:{name}PerSecond", perSecond)
                ),
                ReplenishmentPeriod = TimeSpan.FromSeconds(1),
                QueueLimit = 0,
                AutoReplenishment = true,
            }
        );

    /// <summary>The visitor's address. One IPv6 customer holds at least a /64, so that part
    /// counts as one address.</summary>
    public static string AddressOf(HttpContext http)
    {
        if (http.Connection.RemoteIpAddress is not { } address)
            return "unknown";
        if (address.IsIPv4MappedToIPv6)
            address = address.MapToIPv4();
        return address.AddressFamily == AddressFamily.InterNetworkV6
            ? new IPNetwork(
                new IPAddress([.. address.GetAddressBytes()[..8], .. new byte[8]]),
                64
            ).ToString()
            : address.ToString();
    }
}

/// <summary>Requests of one account per minute; with <paramref name="query"/> only those that carry
/// this parameter count.</summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class AccountBudgetAttribute(string kind, int perMinute, string? query = null)
    : Attribute
{
    public string Kind => kind;
    public int PerMinute => perMinute;
    public string? Query => query;
}

/// <summary>Applied after session validation, so a made-up or ended token counts for the address,
/// like a request without one. Each account has its own budget for the whole API, and smaller ones
/// for some endpoints.</summary>
public sealed class AccountLimits : IDisposable
{
    private readonly PartitionedRateLimiter<HttpContext> api,
        endpoint,
        both;

    public AccountLimits(IConfiguration settings)
    {
        api = PartitionedRateLimiter.Create<HttpContext, string>(http =>
            http.Request.Path.StartsWithSegments("/api")
            && !RequestLimits.IsPicture(http.Request)
            && http.GetEndpoint()?.Metadata.GetMetadata<CountsItselfAttribute>() is null
                ? RequestLimits.Bucket(settings, "Api", WhoseOf(http), 300, 10)
                : RateLimitPartition.GetNoLimiter("")
        );
        endpoint = PartitionedRateLimiter.Create<HttpContext, string>(http =>
        {
            var budget = http.GetEndpoint()?.Metadata.GetMetadata<AccountBudgetAttribute>();
            if (
                budget is null
                || (budget.Query != null && !http.Request.Query.ContainsKey(budget.Query))
            )
                return RateLimitPartition.GetNoLimiter("");
            return RateLimitPartition.GetFixedWindowLimiter(
                $"{budget.Kind}:{WhoseOf(http)}",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = Math.Max(
                        1,
                        settings.GetValue($"RateLimiting:{budget.Kind}PerMinute", budget.PerMinute)
                    ),
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0,
                }
            );
        });
        both = PartitionedRateLimiter.CreateChained(api, endpoint);
    }

    private static string WhoseOf(HttpContext http) =>
        http.User.Identity?.IsAuthenticated == true && http.User.UserId() is int id
            ? $"user:{id}"
            : $"ip:{RequestLimits.AddressOf(http)}";

    public async Task Check(HttpContext http, RequestDelegate next)
    {
        using var lease = both.AttemptAcquire(http);
        if (lease.IsAcquired)
        {
            await next(http);
            return;
        }
        http.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        await Reject(http, lease, http.RequestAborted);
    }

    public static async ValueTask Reject(
        HttpContext http,
        RateLimitLease lease,
        CancellationToken ct
    )
    {
        http.Response.Headers.CacheControl = "no-store";
        if (lease.TryGetMetadata(MetadataName.RetryAfter, out var retry))
            http.Response.Headers.RetryAfter = Math.Max(1, (int)Math.Ceiling(retry.TotalSeconds))
                .ToString();
        await http.Response.WriteAsJsonAsync(
            new ErrorResponse([
                new ErrorDetail("RATE_LIMITED", "Too many requests. Try again later."),
            ]),
            ct
        );
    }

    public void Dispose()
    {
        both.Dispose();
        api.Dispose();
        endpoint.Dispose();
    }
}
