using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Recall.Api.Account;
using Recall.Api.Common;

namespace Recall.Api.Auth;

/// <summary>Register, login, refresh and logout (JWT + rotating refresh cookie + CSRF).</summary>
public class AuthController(
    RecallDbContext db,
    PasswordHasher hasher,
    JwtTokenService jwt,
    AttemptThrottle throttle,
    SignInLimits signIns,
    RefreshLimits refreshes,
    TotpVault vault,
    SessionCookies cookies,
    LoginSessions sessions,
    SignUp signUp
) : ApiControllerBase
{
    [HttpPost("auth/register")]
    [EnableRateLimiting(AuthRateLimiter.Policy)]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> Register(RegisterRequest req, CancellationToken ct)
    {
        if (!signUp.Open)
            return SignUp.Refused();

        // Bound the raw value first, then validate the address as it will be stored.
        var emailError = Validation.CheckTitle(req.Email, 200, "Email");
        var normalizedEmail = emailError == null ? req.Email.Trim().ToLowerInvariant() : null;
        if (emailError is null && !Validation.IsValidEmail(normalizedEmail!))
            emailError = "Email address format is invalid.";
        var passwordError = PasswordHasher.CheckNew(req.Password);
        var nameError = Validation.CheckTitle(req.DisplayName, 100, "DisplayName");
        var firstError = emailError ?? passwordError ?? nameError;
        if (firstError != null)
            return ValidationError("Body", firstError);
        if (DisplayNames.Reserved(req.DisplayName))
            return DisplayNames.Refusal();

        if (await db.Users.AnyAsync(u => u.Email == normalizedEmail, ct))
            return ConflictError($"A user with email '{normalizedEmail}' already exists.");

        var user = new AppUser
        {
            Email = normalizedEmail!,
            DisplayName = req.DisplayName.Trim(),
            Role = "Contributor",
            PasswordHash = hasher.Hash(req.Password),
            CreatedAt = DateTime.UtcNow,
        };
        db.Users.Add(user);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex)
            when (db.Entry(user).State == EntityState.Added && IsUniqueViolation(ex))
        {
            // Concurrent registration on the same email: the unique index wins.
            return ConflictError($"A user with email '{normalizedEmail}' already exists.");
        }

        var (refreshToken, sessionId) = await sessions.IssueAsync(
            user,
            Request.Headers.UserAgent.ToString(),
            ct
        );
        var answer = StartSession(user, refreshToken, sessionId);
        return Created("/api/v1/me/dashboard", answer);
    }

    // Limited by SignInLimits instead of the "auth" policy: a right log-in uses up nothing.
    [HttpPost("auth/login")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> Login(LoginRequest req, CancellationToken ct)
    {
        var emailError = Validation.CheckTitle(req.Email, 200, "Email");
        if (emailError != null)
            return ValidationError("Body", emailError);

        var (entered, full) = await signIns.EnterAsync(RequestLimits.AddressOf(HttpContext), ct);
        if (entered is null)
            return SignInLimits.TooMany(full);
        using var place = entered;
        var normalizedEmail = req.Email.Trim().ToLowerInvariant();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == normalizedEmail, ct);
        // Online guessing limit per client IP + account (password and 2FA failures both count).
        var throttleKey = $"login:{RequestLimits.AddressOf(HttpContext)}:{normalizedEmail}";
        var password = req.Password ?? "";
        // The attempt is reserved before the slow hash, so a concurrent burst cannot overshoot.
        if (throttle.Admit(throttleKey) is { } wait)
            return AttemptThrottle.TooMany(wait);
        if (user is null && password.Length <= PasswordHasher.MaxPasswordLength)
            hasher.VerifyMissingUser(password); // equal timing for known and unknown emails
        if (
            user is null
            || password.Length > PasswordHasher.MaxPasswordLength
            || !hasher.Verify(password, user.PasswordHash)
        )
            return Error(
                StatusCodes.Status401Unauthorized,
                "INVALID_CREDENTIALS",
                "Email or password is incorrect."
            );
        // A reset may have committed during PBKDF2. Serialize the recheck, rehash and session insert.
        await using var loginTx = await db.Database.BeginTransactionAsync(ct);
        var checkedHash = user.PasswordHash;
        await SessionGuard.LockUserAsync(db, user.Id, ct);
        await db.Entry(user).ReloadAsync(ct);
        if (db.Entry(user).State == EntityState.Detached || user.PasswordHash != checkedHash)
            return Error(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
        if (user.TotpEnabled && string.IsNullOrWhiteSpace(req.TotpCode))
            place.GiveBack(); // the password is right and the code comes with the next request
        // Second factor only after the password matched (no 2FA-status oracle).
        if (await LoginTotp.CheckAsync(db, vault, user, req.TotpCode, ct) is { } totpFailure)
            return totpFailure;
        place.GiveBack();
        throttle.Reset(throttleKey);
        // Hashes made with fewer PBKDF2 iterations are upgraded while the password is known.
        if (hasher.NeedsRehash(user.PasswordHash))
        {
            user.PasswordHash = hasher.Hash(password);
            await db.SaveChangesAsync(ct);
        }

        var (refreshToken, sessionId) = await sessions.IssueAsync(
            user,
            Request.Headers.UserAgent.ToString(),
            ct
        );
        await loginTx.CommitAsync(ct);
        var answer = StartSession(user, refreshToken, sessionId);
        return Ok(answer);
    }

    [HttpPost("auth/refresh")]
    [CountsItself]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> Refresh(
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] RefreshRequest? req,
        CancellationToken ct
    )
    {
        // The SPA sends the refresh token in the HttpOnly cookie; Postman sends it in the body.
        var presented = string.IsNullOrWhiteSpace(req?.RefreshToken)
            ? Request.Cookies["recall_refresh"]
            : req.RefreshToken;
        if (string.IsNullOrWhiteSpace(presented))
            return NotValid(); // a cookie that ran out is no try
        if (!JwtTokenService.TryHashRefreshToken(presented, out var tokenHash))
            return refreshes.Unknown(HttpContext, NotValid());

        var stored = await db
            .RefreshTokens.Include(t => t.User)
            .FirstOrDefaultAsync(t => t.TokenHash == tokenHash, ct);

        if (stored is null)
            return refreshes.Unknown(HttpContext, NotValid());

        // The cookie is an ambient credential, so cookie-based refresh must also
        // prove same-site intent with the CSRF header. Checked before any side
        // effect: a forged request cannot even trigger replay revocation.
        var viaCookie = string.IsNullOrWhiteSpace(req?.RefreshToken);
        if (viaCookie && !cookies.CsrfValid(HttpContext, stored.FamilyId))
            return refreshes.Unknown(HttpContext, CsrfRejected());
        // A used token goes on whatever was counted: it must always end its family.
        if (stored.RevokedAt is null && refreshes.Full(HttpContext) is { } full)
            return full;

        // Serialize refresh/replay/logout for this user on the Users row (SELECT
        // ... FOR UPDATE). All token rows of a family share the user, so a row
        // lock taken here makes concurrent rotation, replay-revocation, and
        // logout family-wide updates run one at a time — no successor can escape
        // a revocation that races it.
        await using var familyTx = await db.Database.BeginTransactionAsync(ct);
        await SessionGuard.LockUserAsync(db, stored.User.Id, ct);

        if (stored.RevokedAt is not null)
        {
            // Reuse of a rotated token: revoke that token's family only (replay protection).
            await db
                .RefreshTokens.Where(t => t.FamilyId == stored.FamilyId && t.RevokedAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, DateTime.UtcNow), ct);
            await familyTx.CommitAsync(ct);
            return Reused();
        }

        if (stored.ExpiresAt <= DateTime.UtcNow)
        {
            await familyTx.CommitAsync(ct);
            return Error(
                StatusCodes.Status401Unauthorized,
                "REFRESH_TOKEN_EXPIRED",
                "Refresh token has expired."
            );
        }

        // Atomic rotation in ONE transaction: generate the successor first, then
        // conditionally claim the old token and insert the replacement together.
        // Concurrent refreshes with the same token: the first update wins, the
        // second sees 0 rows and is treated as token reuse (family revoked).
        var now = DateTime.UtcNow;
        var newToken = JwtTokenService.GenerateRefreshToken();
        var newHash = JwtTokenService.HashRefreshToken(newToken);

        var claimed = await db
            .RefreshTokens.Where(t => t.Id == stored.Id && t.RevokedAt == null && t.ExpiresAt > now)
            .ExecuteUpdateAsync(
                s =>
                    s.SetProperty(t => t.RevokedAt, now)
                        .SetProperty(t => t.ReplacedByTokenHash, newHash),
                ct
            );
        if (claimed == 0)
        {
            // Lost the race OR expired between read and claim: treat as reuse so
            // the advertised replay policy does not depend on timing.
            await db
                .RefreshTokens.Where(t => t.FamilyId == stored.FamilyId && t.RevokedAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, now), ct);
            await familyTx.CommitAsync(ct);
            return Reused();
        }

        db.RefreshTokens.Add(
            new RefreshToken
            {
                UserId = stored.User.Id,
                TokenHash = newHash,
                FamilyId = stored.FamilyId,
                ExpiresAt = DateTime.UtcNow.Add(jwt.RefreshTokenLifetime),
                CreatedAt = DateTime.UtcNow,
                Device = stored.Device,
            }
        );
        await db.SaveChangesAsync(ct);
        await SessionGuard.PruneDeadFamiliesAsync(db, stored.User.Id, now, ct);
        await familyTx.CommitAsync(ct);
        // auth_time stays the login's time: refresh proves possession, not the password.
        var authTime = await db
            .RefreshTokens.Where(t => t.FamilyId == stored.FamilyId)
            .MinAsync(t => t.CreatedAt, ct);

        // Browser flow (cookie): never return the raw refresh token in JSON — XSS cannot
        // read the HttpOnly cookie, and the rotation happens only through it.
        return Ok(
            sessions.Answer(
                HttpContext,
                stored.User,
                newToken,
                stored.FamilyId,
                authTime,
                hideToken: viaCookie
            )
        );
    }

    // Somebody who is signed in is never refused here; only tokens nobody knows are counted.
    [HttpPost("auth/logout")]
    [CountsItself]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> Logout(
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] RefreshRequest? req,
        CancellationToken ct
    )
    {
        // Bearer OR refresh-cookie authentication: a browser whose 15-minute
        // access token has already expired must still be able to log out. The
        // valid refresh cookie identifies the user just as reliably.
        var presented = string.IsNullOrWhiteSpace(req?.RefreshToken)
            ? Request.Cookies["recall_refresh"]
            : req.RefreshToken;
        var viaBody = !string.IsNullOrWhiteSpace(req?.RefreshToken);
        var userId = CurrentUserId;
        RefreshToken? stored = null;
        if (JwtTokenService.TryHashRefreshToken(presented, out var tokenHash))
            stored = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == tokenHash, ct);
        if (stored is not null && userId is not null && stored.UserId != userId)
            stored = null; // not this user's token
        if (userId is null)
        {
            if (stored is null || stored.RevokedAt is not null)
                return refreshes.Unknown(HttpContext, UnauthorizedError());
            userId = stored.UserId;
        }
        // Same CSRF rule as refresh when the cookie alone authenticates. A bearer is
        // not ambient (a cross-site page cannot attach it), so it needs no CSRF token.
        var viaBearer = CurrentUserId is not null;
        if (
            stored is not null
            && !viaBody
            && !viaBearer
            && !cookies.CsrfValid(HttpContext, stored.FamilyId)
        )
            return refreshes.Unknown(HttpContext, CsrfRejected());

        // End the presented token's family AND the bearer's own session (sid), so a
        // bearer-only logout also ends its refresh family and the bearer itself.
        var families = new List<Guid>();
        if (stored is not null)
            families.Add(stored.FamilyId);
        if (User.SessionId() is { } sid && !families.Contains(sid))
            families.Add(sid);
        if (families.Count > 0)
        {
            // Serialize against refresh/replay/session revoke for this user.
            await using var familyTx = await db.Database.BeginTransactionAsync(ct);
            await SessionGuard.LockUserAsync(db, userId.Value, ct);
            await SessionGuard.RevokeFamiliesAsync(db, userId.Value, families, ct);
            await familyTx.CommitAsync(ct);
        }

        cookies.Delete(HttpContext);
        return NoContent();
    }

    // Browsers (Origin) get the refresh token only in the HttpOnly cookie, so an XSS script
    // cannot steal it. The body carries it only for tools outside a browser.
    private AuthResponse StartSession(AppUser user, string refreshToken, Guid sessionId) =>
        sessions.Answer(
            HttpContext,
            user,
            refreshToken,
            sessionId,
            DateTime.UtcNow,
            hideToken: Request.Headers.ContainsKey("Origin")
        );

    private static ObjectResult NotValid() =>
        Error(
            StatusCodes.Status401Unauthorized,
            "INVALID_REFRESH_TOKEN",
            "Refresh token is not valid."
        );

    private static ObjectResult Reused() =>
        Error(
            StatusCodes.Status401Unauthorized,
            "REFRESH_TOKEN_REUSED",
            "Refresh token was already used. All sessions of this login were revoked."
        );

    private static ObjectResult CsrfRejected() =>
        Error(
            StatusCodes.Status403Forbidden,
            "CSRF_TOKEN_INVALID",
            $"Cookie-authenticated requests need the {CsrfTokenService.HeaderName} header matching the {CsrfTokenService.CookieName} cookie."
        );

    /// <summary>True when the exception is specifically a PostgreSQL unique-index
    /// violation.</summary>
    private static bool IsUniqueViolation(DbUpdateException ex) =>
        ex.InnerException is PostgresException { SqlState: "23505" };
}
