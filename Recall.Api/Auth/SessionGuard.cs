using System.Globalization;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Common;

namespace Recall.Api.Auth;

/// <summary>
/// Server-side session authority. An access token is honoured only while its
/// login session (the refresh-token family named by "sid") still has a live
/// token, so logout and DELETE /auth/sessions/{id} end the bearer too.
/// </summary>
public static class SessionGuard
{
    /// <summary>Security changes (2FA setup) need a password/TOTP login at most this old.</summary>
    public static readonly TimeSpan RecentAuthMaxAge = TimeSpan.FromMinutes(10);

    /// <summary>Dead refresh-token families stay for 30 days (recent-ended sessions and replay
    /// diagnostics), then are pruned; live families keep all rows for replay detection and
    /// auth_time.</summary>
    public static readonly TimeSpan DeadFamilyRetention = TimeSpan.FromDays(30);

    public static Guid? SessionId(this ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue("sid"), out var sid) ? sid : null;

    public static async Task<bool> IsLiveAsync(
        RecallDbContext db,
        ClaimsPrincipal user,
        CancellationToken ct = default
    )
    {
        if (user.UserId() is not { } userId || user.SessionId() is not { } sid)
            return false;
        var now = DateTime.UtcNow;
        // Check a signed administrator claim against the current role in the same session query.
        IQueryable<RefreshToken> tokens = db.RefreshTokens;
        if (user.IsAdmin())
            tokens = tokens.Where(t => t.User.Role == "Administrator");
        return await tokens.AnyAsync(
            t =>
                t.FamilyId == sid && t.UserId == userId && t.RevokedAt == null && t.ExpiresAt > now,
            ct
        );
    }

    /// <summary>True when the credentials behind this session were proven recently
    /// ("auth_time").</summary>
    public static bool IsRecentAuth(ClaimsPrincipal user) =>
        long.TryParse(
            user.FindFirstValue("auth_time"),
            NumberStyles.None,
            CultureInfo.InvariantCulture,
            out var seconds
        )
        && DateTimeOffset.UtcNow - DateTimeOffset.FromUnixTimeSeconds(seconds) <= RecentAuthMaxAge;

    /// <summary>
    /// Row lock on the user (inside the caller's transaction). Refresh, logout,
    /// session revoke and every 2FA change take it first, so they run one at a time.
    /// </summary>
    public static Task LockUserAsync(
        RecallDbContext db,
        int userId,
        CancellationToken ct = default
    ) =>
        db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT 1 FROM \"Users\" WHERE \"Id\" = {userId} FOR UPDATE",
            ct
        );

    public static Task<int> RevokeFamiliesAsync(
        RecallDbContext db,
        int userId,
        IReadOnlyCollection<Guid> families,
        CancellationToken ct = default
    ) =>
        db
            .RefreshTokens.Where(t =>
                t.UserId == userId && families.Contains(t.FamilyId) && t.RevokedAt == null
            )
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, DateTime.UtcNow), ct);

    /// <summary>Deletes families that have had no live or recently revoked token since the
    /// retention cutoff. Active families keep all rotated rows untouched.</summary>
    public static Task<int> PruneDeadFamiliesAsync(
        RecallDbContext db,
        int userId,
        DateTime now,
        CancellationToken ct = default
    )
    {
        var cutoff = now - DeadFamilyRetention;
        return db
            .RefreshTokens.Where(t =>
                t.UserId == userId
                && !db.RefreshTokens.Any(r =>
                    r.UserId == userId
                    && r.FamilyId == t.FamilyId
                    && (
                        (r.RevokedAt == null && r.ExpiresAt > cutoff)
                        || (r.RevokedAt != null && r.RevokedAt > cutoff)
                    )
                )
            )
            .ExecuteDeleteAsync(ct);
    }
}
