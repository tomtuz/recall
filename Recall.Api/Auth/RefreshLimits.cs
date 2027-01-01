using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Mvc;
using Recall.Api.Common;

namespace Recall.Api.Auth;

/// <summary>The method counts its own calls (RefreshLimits), so the API budget of an account or of a
/// visitor does not apply; the ceiling of the address still does.</summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class CountsItselfAttribute : Attribute;

/// <summary>
/// Refreshing and signing out, per address. Counted after the token was looked up: unknown tokens use
/// up their own few places, so nobody's made-up ones refuse a classmate with a real session. Real ones
/// have a high ceiling that fills again every second, so whoever meets it is let in moments later.
/// </summary>
public sealed class RefreshLimits : IDisposable
{
    private readonly AttemptThrottle? unknown;
    private readonly PartitionedRateLimiter<string>? real;

    public RefreshLimits(IConfiguration settings, bool enabled)
    {
        if (!enabled)
            return;
        unknown = new(
            Math.Max(1, settings.GetValue("RateLimiting:AuthPermitLimit", 30)),
            TimeSpan.FromSeconds(
                Math.Max(1, settings.GetValue("RateLimiting:AuthWindowSeconds", 60))
            )
        );
        real = PartitionedRateLimiter.Create<string, string>(address =>
            RequestLimits.Bucket(settings, "Refresh", address, 300, 5)
        );
    }

    /// <summary>The answer to a token the server does not know: <paramref name="refusal"/>, or 429
    /// once the address sent too many.</summary>
    public IActionResult Unknown(HttpContext http, IActionResult refusal) =>
        unknown?.Admit(RequestLimits.AddressOf(http)) is { } wait
            ? SignInLimits.TooMany(wait)
            : refusal;

    /// <summary>429 when the address refreshes more real sessions than a few classes do.</summary>
    public IActionResult? Full(HttpContext http)
    {
        using var lease = real?.AttemptAcquire(RequestLimits.AddressOf(http));
        if (lease is null or { IsAcquired: true })
            return null;
        lease.TryGetMetadata(MetadataName.RetryAfter, out var wait);
        return SignInLimits.TooMany(wait);
    }

    public void Dispose() => real?.Dispose();
}
