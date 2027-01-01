using System.Threading.RateLimiting;
using Recall.Api.Common;

namespace Recall.Api.Auth;

/// <summary>Per address: a ceiling for the whole API, and much less for the auth endpoints together (the "auth"
/// policy), except logging in (SignInLimits), refreshing and signing out (RefreshLimits).</summary>
public static class AuthRateLimiter
{
    public const string Policy = "auth";

    public static IServiceCollection AddRecallRateLimits(
        this IServiceCollection services,
        IConfiguration config,
        bool enabled
    )
    {
        var permitLimit = Math.Max(1, config.GetValue("RateLimiting:AuthPermitLimit", 30));
        var windowSeconds = Math.Max(1, config.GetValue("RateLimiting:AuthWindowSeconds", 60));
        services.AddSingleton<AccountLimits>();
        services.AddSingleton(SignInLimits.From(config, enabled));
        services.AddSingleton(_ => new RefreshLimits(config, enabled));
        return services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.GlobalLimiter = RequestLimits.ForAddress(config, enabled);
            options.OnRejected = (context, token) =>
                AccountLimits.Reject(context.HttpContext, context.Lease, token);
            options.AddPolicy(
                Policy,
                httpContext =>
                    enabled
                        ? RateLimitPartition.GetFixedWindowLimiter(
                            partitionKey: RequestLimits.AddressOf(httpContext),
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
