using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Common;

namespace Recall.Api.Auth;

/// <summary>The second step of a login, also asked for by a password reset.</summary>
public static class LoginTotp
{
    /// <summary>
    /// Login second factor. Null = accepted (or 2FA off); otherwise the 401 to return.
    /// The step is claimed with a conditional UPDATE so one code cannot log in twice,
    /// and only while 2FA still uses the secret the code was checked against.
    /// </summary>
    public static async Task<ObjectResult?> CheckAsync(
        RecallDbContext db,
        TotpVault vault,
        AppUser user,
        string? code,
        CancellationToken ct
    )
    {
        if (!user.TotpEnabled)
            return null;
        if (user.TotpSecret is null)
            return ApiErrors.Create(
                StatusCodes.Status401Unauthorized,
                "TOTP_INVALID",
                "Two-factor authentication is unavailable."
            );
        if (string.IsNullOrWhiteSpace(code))
            return ApiErrors.Create(
                StatusCodes.Status401Unauthorized,
                "TOTP_REQUIRED",
                "This account uses two-factor authentication: send totpCode."
            );
        if (
            !TotpService.Verify(
                vault.Read(user.Id, user.TotpSecret),
                code,
                user.TotpLastStep,
                out var step
            )
        )
            return ApiErrors.Create(
                StatusCodes.Status401Unauthorized,
                "TOTP_INVALID",
                "The 6-digit code is not valid."
            );
        var secret = user.TotpSecret;
        var claimed = await db
            .Users.Where(u =>
                u.Id == user.Id
                && u.TotpEnabled
                && u.TotpSecret == secret
                && (u.TotpLastStep == null || u.TotpLastStep < step)
            )
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.TotpLastStep, step), ct);
        return claimed == 1
            ? null
            : ApiErrors.Create(
                StatusCodes.Status401Unauthorized,
                "TOTP_INVALID",
                "The 6-digit code was already used."
            );
    }
}
