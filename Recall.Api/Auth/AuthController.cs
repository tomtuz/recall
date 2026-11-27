using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Recall.Api.Common;
using Recall.Api.Data;

namespace Recall.Api.Auth;

/// <summary>
/// Register, login, refresh and logout. The access token is a 15-minute JWT; the refresh
/// token rotates on every use and lives in an HttpOnly cookie (browsers) or the body (tools).
/// </summary>
[EnableRateLimiting(AuthRateLimiter.Policy)]
[ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
public class AuthController(
    RecallDbContext db,
    PasswordHasher hasher,
    JwtTokenService jwt,
    AuthSettings settings
) : ApiControllerBase
{
    private const string RefreshCookie = "recall_refresh";
    private const string RefreshCookiePath = "/api/v1/auth";

    [AllowAnonymous]
    [HttpPost("auth/register")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Register(RegisterRequest req)
    {
        var emailError = Validation.CheckTitle(req.Email, 200, "Email");
        if (emailError is null && !Validation.IsValidEmail(req.Email))
            emailError = "Email address format is invalid.";
        var passwordError =
            string.IsNullOrWhiteSpace(req.Password) || req.Password.Length < 8
                ? "Password must be at least 8 characters."
            : req.Password.Length > Validation.MaxPasswordLength
                ? $"Password must be at most {Validation.MaxPasswordLength} characters."
            : null;
        var error =
            emailError
            ?? passwordError
            ?? Validation.CheckTitle(req.DisplayName, 100, "DisplayName");
        if (error != null)
            return ValidationError("Body", error);

        var email = req.Email.Trim().ToLowerInvariant();
        var duplicate = ConflictError($"A user with email '{email}' already exists.");
        if (await db.Users.AnyAsync(u => u.Email == email))
            return duplicate;

        var user = new AppUser
        {
            Email = email,
            DisplayName = req.DisplayName.Trim(),
            Role = "Contributor",
            PasswordHash = hasher.Hash(req.Password),
            CreatedAt = DateTime.UtcNow,
        };
        db.Users.Add(user);
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException ex)
            when (db.Entry(user).State == EntityState.Added
                && ex.InnerException is PostgresException { SqlState: "23505" }
            )
        {
            // Concurrent registration on the same email: the unique index wins.
            return duplicate;
        }

        var refreshToken = await IssueRefreshTokenAsync(user);
        return Created("/api/v1/me/dashboard", AuthResponseFor(user, refreshToken));
    }

    [AllowAnonymous]
    [HttpPost("auth/login")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Login(LoginRequest req)
    {
        var emailError = Validation.CheckTitle(req.Email, 200, "Email");
        if (emailError != null)
            return ValidationError("Body", emailError);
        // Same cap as registration: no stored password is longer, so skip hashing oversized input.
        if (req.Password?.Length > Validation.MaxPasswordLength)
            return ValidationError(
                "Body",
                $"Password must be at most {Validation.MaxPasswordLength} characters."
            );

        var email = req.Email.Trim().ToLowerInvariant();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == email);
        // Unknown emails verify a dummy hash so response time does not reveal existence.
        var passwordValid = hasher.Verify(
            req.Password ?? "",
            user?.PasswordHash ?? PasswordHasher.DummyHash
        );
        if (user is null || !passwordValid)
            return Error(
                StatusCodes.Status401Unauthorized,
                "INVALID_CREDENTIALS",
                "Email or password is incorrect."
            );

        var refreshToken = await IssueRefreshTokenAsync(user);
        return Ok(AuthResponseFor(user, refreshToken));
    }

    [AllowAnonymous]
    [HttpPost("auth/refresh")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Refresh(
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] RefreshRequest? req
    )
    {
        // The SPA sends the refresh token in the HttpOnly cookie; Postman sends it in the body.
        var presented = req?.RefreshToken ?? Request.Cookies[RefreshCookie];
        if (!JwtTokenService.TryHashRefreshToken(presented, out var tokenHash))
            return RefreshError("INVALID_REFRESH_TOKEN", "Refresh token is not valid.");

        var stored = await db
            .RefreshTokens.Include(t => t.User)
            .FirstOrDefaultAsync(t => t.TokenHash == tokenHash);
        if (stored is null)
            return RefreshError("INVALID_REFRESH_TOKEN", "Refresh token is not valid.");

        // Serialize refresh, replay and logout for this user on the Users row: all tokens of a
        // family share the user, so concurrent rotation, replay revocation and logout run one
        // at a time and no successor can escape a revocation that races it.
        await using var transaction = await db.Database.BeginTransactionAsync();
        await LockUserAsync(stored.UserId);

        if (stored.RevokedAt is not null)
        {
            // Reuse of a rotated token: revoke that token's family only (replay protection).
            await RevokeFamilyAsync(stored.FamilyId);
            await transaction.CommitAsync();
            return TokenReused();
        }
        if (stored.ExpiresAt <= DateTime.UtcNow)
        {
            await transaction.CommitAsync();
            return RefreshError("REFRESH_TOKEN_EXPIRED", "Refresh token has expired.");
        }

        // Atomic rotation: claim the old token only if it is still live, and add the successor
        // in the same transaction. Of two concurrent refreshes the first claim wins; the second
        // sees 0 rows and is treated as reuse, so the replay policy never depends on timing.
        var now = DateTime.UtcNow;
        var newToken = JwtTokenService.GenerateRefreshToken();
        var newHash = JwtTokenService.HashRefreshToken(newToken);
        var claimed = await db
            .RefreshTokens.Where(t => t.Id == stored.Id && t.RevokedAt == null && t.ExpiresAt > now)
            .ExecuteUpdateAsync(s =>
                s.SetProperty(t => t.RevokedAt, now)
                    .SetProperty(t => t.ReplacedByTokenHash, newHash)
            );
        if (claimed == 0)
        {
            await RevokeFamilyAsync(stored.FamilyId);
            await transaction.CommitAsync();
            return TokenReused();
        }

        db.RefreshTokens.Add(NewRefreshToken(stored.UserId, newHash, stored.FamilyId));
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        SetRefreshCookie(newToken);

        // Cookie flow: the raw token never appears in JSON, where an XSS script could read it.
        var viaCookie = string.IsNullOrWhiteSpace(req?.RefreshToken);
        return Ok(
            new AuthResponse(
                jwt.CreateAccessToken(stored.User),
                viaCookie ? "" : newToken,
                ToUserDto(stored.User)
            )
        );
    }

    [HttpPost("auth/logout")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Logout(
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] RefreshRequest? req
    )
    {
        // Bearer or refresh-cookie authentication: a browser whose 15-minute access token has
        // expired must still be able to log out, and its refresh cookie identifies the user.
        var presented = req?.RefreshToken ?? Request.Cookies[RefreshCookie];
        var hasToken = JwtTokenService.TryHashRefreshToken(presented, out var tokenHash);
        var userId = CurrentUserId;
        if (userId is null && hasToken)
            userId = await db
                .RefreshTokens.Where(t => t.TokenHash == tokenHash && t.RevokedAt == null)
                .Select(t => (int?)t.UserId)
                .FirstOrDefaultAsync();
        if (userId is null)
            return UnauthorizedError();

        // An unknown or garbage token is still a successful logout for the client.
        var stored = hasToken
            ? await db.RefreshTokens.FirstOrDefaultAsync(t =>
                t.TokenHash == tokenHash && t.UserId == userId
            )
            : null;
        if (stored is not null)
        {
            // Revoke the presented token's whole family, including a live successor when the
            // presented token was already rotated.
            await using var transaction = await db.Database.BeginTransactionAsync();
            await LockUserAsync(stored.UserId);
            await RevokeFamilyAsync(stored.FamilyId);
            await transaction.CommitAsync();
        }

        Response.Cookies.Delete(RefreshCookie, new CookieOptions { Path = RefreshCookiePath });
        return NoContent();
    }

    /// <summary>Stores a new refresh token (new family = new login) and sets its cookie.</summary>
    private async Task<string> IssueRefreshTokenAsync(AppUser user)
    {
        var token = JwtTokenService.GenerateRefreshToken();
        db.RefreshTokens.Add(
            NewRefreshToken(user.Id, JwtTokenService.HashRefreshToken(token), Guid.NewGuid())
        );
        await db.SaveChangesAsync();
        SetRefreshCookie(token);
        return token;
    }

    private RefreshToken NewRefreshToken(int userId, string tokenHash, Guid familyId) =>
        new()
        {
            UserId = userId,
            TokenHash = tokenHash,
            FamilyId = familyId,
            ExpiresAt = DateTime.UtcNow.Add(jwt.RefreshTokenLifetime),
            CreatedAt = DateTime.UtcNow,
        };

    /// <summary>
    /// Login and register answer with both tokens. Browsers (requests with an Origin header)
    /// get the refresh token only in the HttpOnly cookie, never in JSON.
    /// </summary>
    private AuthResponse AuthResponseFor(AppUser user, string refreshToken) =>
        new(
            jwt.CreateAccessToken(user),
            Request.Headers.ContainsKey("Origin") ? "" : refreshToken,
            ToUserDto(user)
        );

    private static UserDto ToUserDto(AppUser user) =>
        new(user.Id, user.Email, user.DisplayName, user.Role);

    private void SetRefreshCookie(string refreshToken) =>
        Response.Cookies.Append(
            RefreshCookie,
            refreshToken,
            new CookieOptions
            {
                HttpOnly = true,
                Secure = settings.CookieSecure,
                SameSite = settings.CookieSameSite,
                Expires = DateTimeOffset.UtcNow.Add(jwt.RefreshTokenLifetime),
                Path = RefreshCookiePath,
            }
        );

    private Task LockUserAsync(int userId) =>
        db
            .Users.FromSqlInterpolated(
                $"SELECT * FROM \"Users\" WHERE \"Id\" = {userId} FOR UPDATE"
            )
            .AsNoTracking()
            .LoadAsync();

    private Task<int> RevokeFamilyAsync(Guid familyId) =>
        db
            .RefreshTokens.Where(t => t.FamilyId == familyId && t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, DateTime.UtcNow));

    private static ObjectResult RefreshError(string code, string message) =>
        Error(StatusCodes.Status401Unauthorized, code, message);

    private static ObjectResult TokenReused() =>
        RefreshError(
            "REFRESH_TOKEN_REUSED",
            "Refresh token was already used. All sessions of this login were revoked."
        );
}
