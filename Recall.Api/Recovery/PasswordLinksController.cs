using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Auth;
using Recall.Api.Common;

namespace Recall.Api.Recovery;

public sealed class AccessSearch
{
    public string? Search { get; init; }
}

public sealed class IssuedLink
{
    public required string Token { get; init; }
}

public record LinkHistory(string Issuer, DateTime IssuedAt, DateTime? UsedAt);

public record AccessMember(
    int Id,
    string DisplayName,
    string Email,
    string Role,
    DateTime CreatedAt,
    List<LinkHistory> History
);

[RecoveryPage]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class PasswordLinksController(
    RecallDbContext db,
    PasswordLinks links,
    AttemptThrottle attempts,
    TimeProvider clock
) : ApiControllerBase
{
    private static ObjectResult Denied() =>
        Error(403, "ACCESS_DENIED", "Only administrators can manage account access.");

    [HttpGet("/new-password")]
    [HttpHead("/new-password")]
    [ApiExplorerSettings(IgnoreApi = true)]
    public IActionResult Page() => AccountPage.Open(HttpContext);

    private sealed class Entry
    {
        public int UserId { get; init; }
        public string Issuer { get; init; } = "";
        public DateTime IssuedAt { get; init; }
        public DateTime? UsedAt { get; init; }
    }

    [HttpPost("admin/access")]
    [ProducesResponseType<ListResponse<AccessMember>>(200)]
    [ProducesResponseType<ErrorResponse>(403)]
    public async Task<IActionResult> List(
        AccessSearch filter,
        [FromQuery] int? page,
        [FromQuery] int? pageSize,
        CancellationToken ct
    )
    {
        if (!IsAdmin || !await SessionGuard.IsLiveAsync(db, User, ct))
            return Denied();
        if (PageRequest.Validate(page, pageSize) is { } error)
            return ValidationError(error.Field, error.Message);
        if (filter.Search?.Length > 200)
            return ValidationError("Search", "Use up to 200 characters.");
        var term = filter.Search?.Trim().ToLowerInvariant() ?? "";
        var all = db.Users.AsNoTracking();
        if (term != "")
            all = all.Where(u => u.DisplayName.ToLower().Contains(term) || u.Email.Contains(term));
        var request = PageRequest.From(page, pageSize);
        var total = await all.CountAsync(ct);
        var people = await all.OrderBy(u => u.DisplayName)
            .ThenBy(u => u.Id)
            .Skip(request.Offset)
            .Take(request.Size)
            .Select(u => new
            {
                u.Id,
                u.DisplayName,
                u.Email,
                u.Role,
                u.CreatedAt,
            })
            .ToListAsync(ct);
        var ids = people.Select(u => u.Id).ToArray();
        var cutoff = clock.GetUtcNow().UtcDateTime - PasswordLinks.Retention;
        var entries = await db
            .Database.SqlQuery<Entry>(
                $"""
                SELECT l."UserId", l."IssuedAt", l."UsedAt",
                    CASE WHEN l."IssuerId" IS NULL THEN 'Server console'
                         ELSE concat(coalesce(a."DisplayName", 'Former administrator'), ' #', l."IssuerId") END AS "Issuer"
                FROM "PasswordLinks" l LEFT JOIN "Users" a ON a."Id" = l."IssuerId"
                WHERE l."UserId" = ANY({ids}) AND l."IssuedAt" > {cutoff}
                ORDER BY l."IssuedAt" DESC
                """
            )
            .ToListAsync(ct);
        var history = entries.ToLookup(
            e => e.UserId,
            e => new LinkHistory(e.Issuer, e.IssuedAt, e.UsedAt)
        );
        var rows = people
            .Select(u => new AccessMember(
                u.Id,
                u.DisplayName,
                u.Email,
                u.Role,
                u.CreatedAt,
                history[u.Id].ToList()
            ))
            .ToList();
        return Ok(AccessPage(request, rows, total));
    }

    internal static ListResponse<AccessMember> AccessPage(
        PageRequest request,
        List<AccessMember> rows,
        int total
    )
    {
        var result = request.ToResponse(rows, total, "/api/v1/admin/access");
        return result with
        {
            Links = result.Links.ToDictionary(
                pair => pair.Key,
                pair => Links.Post(pair.Value.Href)
            ),
        };
    }

    [HttpPost("admin/access/{id:int}/password-link")]
    [EnableRateLimiting(AuthRateLimiter.Policy)]
    [ProducesResponseType<IssuedLink>(200)]
    [ProducesResponseType<ErrorResponse>(403)]
    [ProducesResponseType<ErrorResponse>(404)]
    public async Task<IActionResult> Issue(int id, CancellationToken ct)
    {
        if (!IsAdmin || CurrentUserId is not { } issuer)
            return Denied();
        if (!SessionGuard.IsRecentAuth(User))
            return Error(403, "LOGIN_AGAIN", "Log in again before making a password link.");
        if (id == issuer)
            return AdminTarget();
        if (attempts.Admit($"issue:{issuer}") is { } wait)
            return AttemptThrottle.TooMany(wait);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await SessionGuard.LockUserAsync(db, Math.Min(id, issuer), ct);
        await SessionGuard.LockUserAsync(db, Math.Max(id, issuer), ct);
        if (!await SessionGuard.IsLiveAsync(db, User, ct))
            return Denied();
        var role = await db
            .Users.Where(u => u.Id == id)
            .Select(u => u.Role)
            .SingleOrDefaultAsync(ct);
        if (role == null)
            return NotFoundError("Account", id);
        if (role == "Administrator")
            return AdminTarget();
        var token = await links.IssueAsync(id, issuer, ct);
        await tx.CommitAsync(ct);
        return Ok(new IssuedLink { Token = token });
    }

    private static ObjectResult AdminTarget() =>
        Error(
            403,
            "ADMINISTRATOR",
            "Only the server operator can issue a link for an administrator."
        );

    [HttpPost("auth/password-link/check")]
    [EnableRateLimiting(AuthRateLimiter.Policy)]
    [ProducesResponseType(204)]
    [ProducesResponseType<ErrorResponse>(400)]
    public async Task<IActionResult> Check(PasswordLinkCheckRequest form, CancellationToken ct) =>
        await links.FindAsync(form.Token, ct) == 0 ? PasswordLinks.InvalidLink() : NoContent();

    [HttpPost("auth/password-link")]
    [EnableRateLimiting(AuthRateLimiter.Policy)]
    [ProducesResponseType(204)]
    [ProducesResponseType<ErrorResponse>(400)]
    [ProducesResponseType<ErrorResponse>(401)]
    public async Task<IActionResult> Change(PasswordResetRequest form, CancellationToken ct)
    {
        var budget = $"password-link:{RequestLimits.AddressOf(HttpContext)}";
        if (attempts.Admit(budget) is { } wait)
            return AttemptThrottle.TooMany(wait);
        if (await links.ConsumeAsync(form, ct) is { } refusal)
            return refusal;
        attempts.Reset(budget);
        return NoContent();
    }
}
