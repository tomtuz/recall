using Microsoft.EntityFrameworkCore;
using Npgsql;
using Recall.Api.Auth;

namespace Recall.Api;

public static class AuthApi
{
    public static void MapAuthApi(
        this RouteGroupBuilder api,
        bool cookieSecure,
        SameSiteMode cookieSameSite
    )
    {
        api.MapPost(
                "/auth/register",
                async (
                    RecallDbContext db,
                    PasswordHasher hasher,
                    JwtTokenService jwt,
                    HttpContext http,
                    RegisterRequest req
                ) =>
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
                    var nameError = Validation.CheckTitle(req.DisplayName, 100, "DisplayName");
                    var firstError = emailError ?? passwordError ?? nameError;
                    if (firstError != null)
                        return ApiHelpers.ValidationError("Body", firstError);

                    var normalizedEmail = req.Email.Trim().ToLowerInvariant();
                    if (await db.Users.AnyAsync(u => u.Email == normalizedEmail))
                        return ApiHelpers.Conflict(
                            $"A user with email '{normalizedEmail}' already exists."
                        );

                    var user = new AppUser
                    {
                        Email = normalizedEmail,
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
                        when (db.Entry(user).State == EntityState.Added && IsUniqueViolation(ex))
                    {
                        // Concurrent registration on the same email: the unique index wins.
                        return ApiHelpers.Conflict(
                            $"A user with email '{normalizedEmail}' already exists."
                        );
                    }

                    var refreshToken = await IssueRefreshTokenAsync(db, jwt, user);
                    SetRefreshCookie(http, refreshToken, jwt);
                    // The raw refresh token stays out of JSON (HttpOnly cookie only) so an XSS
                    // script cannot steal it; the body returns it only for non-browser tools.
                    var response = Results.Created(
                        $"/api/v1/me/dashboard",
                        new AuthResponse(
                            jwt.CreateAccessToken(user),
                            http.Request.Headers.ContainsKey("Origin") ? "" : refreshToken,
                            new UserDto(user.Id, user.Email, user.DisplayName, user.Role)
                        )
                    );
                    return response;
                }
            )
            .AllowAnonymous()
            .RequireRateLimiting("auth")
            .Produces<ErrorResponse>(StatusCodes.Status429TooManyRequests)
            .Produces<AuthResponse>(StatusCodes.Status201Created)
            .Produces<ErrorResponse>(StatusCodes.Status400BadRequest)
            .Produces<ErrorResponse>(StatusCodes.Status409Conflict);

        api.MapPost(
                "/auth/login",
                async (
                    RecallDbContext db,
                    PasswordHasher hasher,
                    JwtTokenService jwt,
                    HttpContext http,
                    LoginRequest req
                ) =>
                {
                    var emailError = Validation.CheckTitle(req.Email, 200, "Email");
                    if (emailError != null)
                        return ApiHelpers.ValidationError("Body", emailError);
                    // Same cap as registration: no stored password is longer, so skip hashing oversized input.
                    if (req.Password?.Length > Validation.MaxPasswordLength)
                        return ApiHelpers.ValidationError(
                            "Body",
                            $"Password must be at most {Validation.MaxPasswordLength} characters."
                        );

                    var normalizedEmail = req.Email.Trim().ToLowerInvariant();
                    var user = await db.Users.FirstOrDefaultAsync(u => u.Email == normalizedEmail);
                    // Unknown emails verify a dummy hash so response time does not reveal existence.
                    var passwordValid = hasher.Verify(
                        req.Password ?? "",
                        user?.PasswordHash ?? PasswordHasher.DummyHash
                    );
                    if (user is null || !passwordValid)
                        return Results.Json(
                            new ErrorResponse([
                                new ErrorDetail(
                                    "INVALID_CREDENTIALS",
                                    "Email or password is incorrect."
                                ),
                            ]),
                            statusCode: StatusCodes.Status401Unauthorized
                        );

                    var refreshToken = await IssueRefreshTokenAsync(db, jwt, user);
                    SetRefreshCookie(http, refreshToken, jwt);
                    // Same rule as register: browsers get the refresh token only via cookie.
                    return Results.Ok(
                        new AuthResponse(
                            jwt.CreateAccessToken(user),
                            http.Request.Headers.ContainsKey("Origin") ? "" : refreshToken,
                            new UserDto(user.Id, user.Email, user.DisplayName, user.Role)
                        )
                    );
                }
            )
            .AllowAnonymous()
            .RequireRateLimiting("auth")
            .Produces<ErrorResponse>(StatusCodes.Status429TooManyRequests)
            .Produces<AuthResponse>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status400BadRequest)
            .Produces<ErrorResponse>(StatusCodes.Status401Unauthorized);

        api.MapPost(
                "/auth/refresh",
                async (
                    RecallDbContext db,
                    JwtTokenService jwt,
                    HttpContext http,
                    RefreshRequest? req
                ) =>
                {
                    // The SPA sends the refresh token in the HttpOnly cookie; Postman sends it in the body.
                    var presented = req?.RefreshToken ?? http.Request.Cookies["recall_refresh"];
                    if (!JwtTokenService.TryHashRefreshToken(presented, out var tokenHash))
                        return Results.Json(
                            new ErrorResponse([
                                new ErrorDetail(
                                    "INVALID_REFRESH_TOKEN",
                                    "Refresh token is not valid."
                                ),
                            ]),
                            statusCode: StatusCodes.Status401Unauthorized
                        );

                    var stored = await db
                        .RefreshTokens.Include(t => t.User)
                        .FirstOrDefaultAsync(t => t.TokenHash == tokenHash);

                    if (stored is null)
                        return Results.Json(
                            new ErrorResponse([
                                new ErrorDetail(
                                    "INVALID_REFRESH_TOKEN",
                                    "Refresh token is not valid."
                                ),
                            ]),
                            statusCode: StatusCodes.Status401Unauthorized
                        );

                    // Serialize refresh/replay/logout for this user on the Users row (SELECT
                    // ... FOR UPDATE). All token rows of a family share the user, so a row
                    // lock taken here makes concurrent rotation, replay-revocation, and
                    // logout family-wide updates run one at a time — no successor can escape
                    // a revocation that races it.
                    await using var familyTx = await db.Database.BeginTransactionAsync();
                    await db
                        .Users.FromSqlInterpolated(
                            $"SELECT * FROM \"Users\" WHERE \"Id\" = {stored.User.Id} FOR UPDATE"
                        )
                        .AsNoTracking()
                        .LoadAsync();

                    if (stored.RevokedAt is not null)
                    {
                        // Reuse of a rotated token: revoke that token's family only (replay protection).
                        await db
                            .RefreshTokens.Where(t =>
                                t.FamilyId == stored.FamilyId && t.RevokedAt == null
                            )
                            .ExecuteUpdateAsync(s =>
                                s.SetProperty(t => t.RevokedAt, DateTime.UtcNow)
                            );
                        await familyTx.CommitAsync();
                        return Results.Json(
                            new ErrorResponse([
                                new ErrorDetail(
                                    "REFRESH_TOKEN_REUSED",
                                    "Refresh token was already used. All sessions of this login were revoked."
                                ),
                            ]),
                            statusCode: StatusCodes.Status401Unauthorized
                        );
                    }

                    if (stored.ExpiresAt <= DateTime.UtcNow)
                    {
                        await familyTx.CommitAsync();
                        return Results.Json(
                            new ErrorResponse([
                                new ErrorDetail(
                                    "REFRESH_TOKEN_EXPIRED",
                                    "Refresh token has expired."
                                ),
                            ]),
                            statusCode: StatusCodes.Status401Unauthorized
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
                        .RefreshTokens.Where(t =>
                            t.Id == stored.Id && t.RevokedAt == null && t.ExpiresAt > now
                        )
                        .ExecuteUpdateAsync(s =>
                            s.SetProperty(t => t.RevokedAt, now)
                                .SetProperty(t => t.ReplacedByTokenHash, newHash)
                        );
                    if (claimed == 0)
                    {
                        // Lost the race OR expired between read and claim: treat as reuse so
                        // the advertised replay policy does not depend on timing.
                        await db
                            .RefreshTokens.Where(t =>
                                t.FamilyId == stored.FamilyId && t.RevokedAt == null
                            )
                            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, now));
                        await familyTx.CommitAsync();
                        return Results.Json(
                            new ErrorResponse([
                                new ErrorDetail(
                                    "REFRESH_TOKEN_REUSED",
                                    "Refresh token was already used. All sessions of this login were revoked."
                                ),
                            ]),
                            statusCode: StatusCodes.Status401Unauthorized
                        );
                    }

                    db.RefreshTokens.Add(
                        new RefreshToken
                        {
                            UserId = stored.User.Id,
                            TokenHash = newHash,
                            FamilyId = stored.FamilyId,
                            ExpiresAt = DateTime.UtcNow.Add(jwt.RefreshTokenLifetime),
                            CreatedAt = DateTime.UtcNow,
                        }
                    );
                    await db.SaveChangesAsync();
                    await familyTx.CommitAsync();
                    SetRefreshCookie(http, newToken, jwt);

                    // Browser flow (cookie): never return the raw refresh token in JSON — XSS cannot
                    // read the HttpOnly cookie, and the rotation happens only through it.
                    var viaCookie = string.IsNullOrWhiteSpace(req?.RefreshToken);
                    return Results.Ok(
                        new AuthResponse(
                            jwt.CreateAccessToken(stored.User),
                            viaCookie ? "" : newToken,
                            new UserDto(
                                stored.User.Id,
                                stored.User.Email,
                                stored.User.DisplayName,
                                stored.User.Role
                            )
                        )
                    );
                }
            )
            .AllowAnonymous()
            .RequireRateLimiting("auth")
            .Produces<ErrorResponse>(StatusCodes.Status429TooManyRequests)
            .Produces<AuthResponse>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status401Unauthorized);

        api.MapPost(
                "/auth/logout",
                async (RecallDbContext db, HttpContext http, RefreshRequest? req) =>
                {
                    // Bearer OR refresh-cookie authentication: a browser whose 15-minute
                    // access token has already expired must still be able to log out. The
                    // valid refresh cookie identifies the user just as reliably.
                    var presented = req?.RefreshToken ?? http.Request.Cookies["recall_refresh"];
                    int? userId = http.User.UserId();
                    if (
                        userId is null
                        && JwtTokenService.TryHashRefreshToken(presented, out var cookieHash)
                    )
                    {
                        userId = await db
                            .RefreshTokens.Where(t =>
                                t.TokenHash == cookieHash && t.RevokedAt == null
                            )
                            .Select(t => (int?)t.UserId)
                            .FirstOrDefaultAsync();
                    }
                    if (userId is null)
                        return ApiHelpers.Unauthorized();

                    if (!JwtTokenService.TryHashRefreshToken(presented, out var tokenHash))
                    {
                        http.Response.Cookies.Delete(
                            "recall_refresh",
                            new CookieOptions { Path = "/api/v1/auth" }
                        );
                        return Results.NoContent(); // unknown/garbage token: still a successful logout for the client
                    }
                    var stored = await db.RefreshTokens.FirstOrDefaultAsync(t =>
                        t.TokenHash == tokenHash && t.UserId == userId
                    );
                    if (stored is not null)
                    {
                        // Serialize against refresh/replay for this user, then revoke the
                        // presented token's ENTIRE family — including when the presented token
                        // was already rotated and its successor is still live.
                        await using var familyTx = await db.Database.BeginTransactionAsync();
                        await db
                            .Users.FromSqlInterpolated(
                                $"SELECT * FROM \"Users\" WHERE \"Id\" = {stored.UserId} FOR UPDATE"
                            )
                            .AsNoTracking()
                            .LoadAsync();
                        await db
                            .RefreshTokens.Where(t =>
                                t.FamilyId == stored.FamilyId && t.RevokedAt == null
                            )
                            .ExecuteUpdateAsync(s =>
                                s.SetProperty(t => t.RevokedAt, DateTime.UtcNow)
                            );
                        await familyTx.CommitAsync();
                    }

                    http.Response.Cookies.Delete(
                        "recall_refresh",
                        new CookieOptions { Path = "/api/v1/auth" }
                    );
                    return Results.NoContent();
                }
            )
            .RequireRateLimiting("auth")
            .Produces<ErrorResponse>(StatusCodes.Status429TooManyRequests)
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorResponse>(StatusCodes.Status401Unauthorized);

        void SetRefreshCookie(HttpContext http, string refreshToken, JwtTokenService jwt)
        {
            http.Response.Cookies.Append(
                "recall_refresh",
                refreshToken,
                new CookieOptions
                {
                    HttpOnly = true,
                    Secure = cookieSecure,
                    SameSite = cookieSameSite,
                    Expires = DateTimeOffset.UtcNow.Add(jwt.RefreshTokenLifetime),
                    Path = "/api/v1/auth",
                }
            );
        }

        static async Task<string> IssueRefreshTokenAsync(
            RecallDbContext db,
            JwtTokenService jwt,
            AppUser user,
            Guid? familyId = null
        )
        {
            var token = JwtTokenService.GenerateRefreshToken();
            db.RefreshTokens.Add(
                new RefreshToken
                {
                    UserId = user.Id,
                    TokenHash = JwtTokenService.HashRefreshToken(token),
                    FamilyId = familyId ?? Guid.NewGuid(),
                    ExpiresAt = DateTime.UtcNow.Add(jwt.RefreshTokenLifetime),
                    CreatedAt = DateTime.UtcNow,
                }
            );
            await db.SaveChangesAsync();
            return token;
        }
    }

    /// <summary>True when the exception is specifically a PostgreSQL unique-index violation.</summary>
    private static bool IsUniqueViolation(DbUpdateException ex) =>
        ex.InnerException is PostgresException { SqlState: "23505" };
}

public record RegisterRequest(string Email, string Password, string DisplayName);

public record LoginRequest(string Email, string Password);

public record RefreshRequest(string RefreshToken);

public record UserDto(int Id, string Email, string DisplayName, string Role);

public record AuthResponse(string AccessToken, string RefreshToken, UserDto User);
