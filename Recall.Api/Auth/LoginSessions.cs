namespace Recall.Api.Auth;

/// <summary>What register, login and refresh share: a new login session (one refresh-token
/// family) and the answer that carries its tokens.</summary>
public sealed class LoginSessions(RecallDbContext db, JwtTokenService jwt, SessionCookies cookies)
{
    public async Task<(string Token, Guid SessionId)> IssueAsync(
        AppUser user,
        string userAgent,
        CancellationToken ct
    )
    {
        var now = DateTime.UtcNow;
        await SessionGuard.PruneDeadFamiliesAsync(db, user.Id, now, ct);
        var token = JwtTokenService.GenerateRefreshToken();
        var familyId = Guid.NewGuid();
        db.RefreshTokens.Add(
            new RefreshToken
            {
                UserId = user.Id,
                TokenHash = JwtTokenService.HashRefreshToken(token),
                FamilyId = familyId,
                ExpiresAt = now.Add(jwt.RefreshTokenLifetime),
                CreatedAt = now,
                Device = DeviceLabel.From(userAgent),
            }
        );
        await db.SaveChangesAsync(ct);
        return (token, familyId);
    }

    /// <summary>Sets the cookies and builds the body. Call it after the tokens are
    /// committed.</summary>
    public AuthResponse Answer(
        HttpContext http,
        AppUser user,
        string refreshToken,
        Guid sessionId,
        DateTime authTime,
        bool hideToken
    )
    {
        var csrfToken = cookies.Set(http, refreshToken, sessionId, jwt);
        return new(
            jwt.CreateAccessToken(user, sessionId, authTime),
            hideToken ? "" : refreshToken,
            new UserDto(user.Id, user.Email, user.DisplayName, user.Role),
            csrfToken
        );
    }
}
