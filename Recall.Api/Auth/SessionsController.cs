using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Common;

namespace Recall.Api.Auth;

/// <summary>Login sessions of the caller. A session = one login = one refresh-token family
/// (rotations stay in it).</summary>
public class SessionsController(RecallDbContext db) : ApiControllerBase
{
    // A session = one login = one refresh-token family (rotations stay in it).
    [HttpGet("auth/sessions")]
    [EnableRateLimiting(AuthRateLimiter.Policy)]
    [ProducesResponseType<List<SessionDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        var userId = CurrentUserId;
        if (userId is null)
            return UnauthorizedError();
        Guid? currentSid = Guid.TryParse(User.FindFirstValue("sid"), out var sid) ? sid : null;
        var now = DateTime.UtcNow;
        var cutoff = now - SessionGuard.DeadFamilyRetention;
        var grouped = await db
            .RefreshTokens.Where(t => t.UserId == userId)
            .GroupBy(t => t.FamilyId)
            .Where(g =>
                g.Count(t =>
                    (t.RevokedAt == null && t.ExpiresAt > cutoff)
                    || (t.RevokedAt != null && t.RevokedAt > cutoff)
                ) > 0
            )
            .Select(g => new
            {
                Id = g.Key,
                StartedAt = g.Min(t => t.CreatedAt),
                LastRotatedAt = g.Max(t => t.CreatedAt),
                ExpiresAt = g.Max(t => t.ExpiresAt),
                Count = g.Count(),
                Active = g.Count(t => t.RevokedAt == null && t.ExpiresAt > now) > 0,
                Device = g.Max(t => t.Device),
            })
            .OrderByDescending(s => s.LastRotatedAt)
            .ToListAsync(ct);
        var sessions = grouped
            .Select(s => new SessionDto(
                s.Id,
                s.StartedAt,
                s.LastRotatedAt,
                s.ExpiresAt,
                s.Count - 1,
                s.Active,
                s.Id == currentSid,
                s.Device
            ))
            .ToList();
        return Ok(sessions);
    }

    [HttpDelete("auth/sessions/{id:guid}")]
    [EnableRateLimiting(AuthRateLimiter.Policy)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Revoke(Guid id, CancellationToken ct)
    {
        if (CurrentUserId is not { } userId)
            return UnauthorizedError();
        // Same User-row lock as refresh/logout: a refresh racing this revoke
        // either finishes first (its successor is revoked here) or runs after
        // and finds its token already revoked.
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await SessionGuard.LockUserAsync(db, userId, ct);
        if (!await db.RefreshTokens.AnyAsync(t => t.FamilyId == id && t.UserId == userId, ct))
            return NotFoundError("Session", id);
        await SessionGuard.RevokeFamiliesAsync(db, userId, [id], ct);
        await tx.CommitAsync(ct);
        return NoContent();
    }
}
