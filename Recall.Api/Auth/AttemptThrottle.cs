using System.Collections.Concurrent;
using System.Globalization;
using Recall.Api.Common;

namespace Recall.Api.Auth;

/// <summary>
/// Attempt throttle (login, 2FA codes): each attempt is reserved atomically when
/// it is admitted, before the slow verification, so concurrent requests cannot
/// overshoot: at most <c>limit</c> unsuccessful attempts per key and window, the
/// rest get 429. Success calls <see cref="Reset"/>. In-memory, per API instance.
/// </summary>
public class AttemptThrottle(int limit, TimeSpan window, int maxEntries = 10_000)
{
    private readonly ConcurrentDictionary<string, (int Count, DateTime Start)> attempts = new();
    private readonly Lock pruneLock = new();

    public int Count => attempts.Count;

    /// <summary>Reserves one attempt. Null = admitted; otherwise the time until the window
    /// ends.</summary>
    public TimeSpan? Admit(string key)
    {
        var now = DateTime.UtcNow;
        if (!attempts.ContainsKey(key) && attempts.Count >= maxEntries)
            Trim(now);
        // AddOrUpdate retries on contention, so every caller gets its own count.
        var entry = attempts.AddOrUpdate(
            key,
            _ => (1, now),
            (_, e) => now - e.Start >= window ? (1, now) : (e.Count + 1, e.Start)
        );
        return entry.Count > limit ? window - (now - entry.Start) : null;
    }

    private void Trim(DateTime now)
    {
        lock (pruneLock)
        {
            if (attempts.Count < maxEntries)
                return;
            // Each entry is removed only as it was read: one that counted on meanwhile stays.
            foreach (var entry in attempts)
                if (now - entry.Value.Start >= window)
                    attempts.TryRemove(entry);
            var cap = Math.Max(1, maxEntries);
            var target = cap - Math.Max(1, cap / 10);
            if (attempts.Count <= target)
                return;
            var drop = attempts.Count - target;
            // Drop low-count flood entries first so blocked keys survive a distributed flood.
            // ToArray is the dictionary's own snapshot; LINQ on the live one can throw while it grows.
            foreach (
                var victim in attempts
                    .ToArray()
                    .OrderBy(p => p.Value.Count > limit ? 1 : 0)
                    .ThenBy(p => p.Value.Count)
                    .ThenBy(p => p.Value.Start)
                    .Take(drop)
            )
                attempts.TryRemove(victim);
        }
    }

    public void Reset(string key) => attempts.TryRemove(key, out _);

    public static HeaderResult TooMany(TimeSpan retryAfter) =>
        new(
            ApiErrors.Create(
                StatusCodes.Status429TooManyRequests,
                "TOO_MANY_ATTEMPTS",
                "Too many failed attempts. Try again later."
            ),
            "Retry-After",
            Math.Ceiling(retryAfter.TotalSeconds).ToString(CultureInfo.InvariantCulture)
        );
}
