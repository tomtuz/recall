using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Common;

namespace Recall.Api.Auth;

/// <summary>Two-step sign-in (TOTP): status, set up, switch on and off.</summary>
public class TotpController(RecallDbContext db, TotpVault vault, AttemptThrottle throttle)
    : ApiControllerBase
{
    [HttpGet("auth/totp")]
    [EnableRateLimiting(AuthRateLimiter.Policy)]
    [ProducesResponseType<TotpStatusDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Status(CancellationToken ct)
    {
        var account = CurrentUserId is { } id
            ? await db.Users.FirstOrDefaultAsync(u => u.Id == id, ct)
            : null;
        if (account is null)
            return UnauthorizedError();
        return Ok(
            new TotpStatusDto(
                account.TotpEnabled,
                !account.TotpEnabled && account.TotpSecret is not null
            )
        );
    }

    // Step 1: a new secret is stored as pending; 2FA is not active until /enable.
    // Step-up: only a session whose password login is recent may enroll.
    [HttpPost("auth/totp/setup")]
    [EnableRateLimiting(AuthRateLimiter.Policy)]
    [ProducesResponseType<TotpSetupDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> Setup(CancellationToken ct)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();
        if (!SessionGuard.IsRecentAuth(User))
            return ReauthRequired();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var account = await LockAccountAsync(ct);
        if (account is null)
            return UnauthorizedError();
        if (account.TotpEnabled)
            return Error(
                StatusCodes.Status409Conflict,
                "TOTP_ALREADY_ENABLED",
                "Two-factor authentication is already enabled. Disable it first."
            );
        var secret = TotpService.NewSecret();
        account.TotpSecret = vault.Protect(account.Id, secret);
        account.TotpLastStep = null;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        var uri = TotpService.OtpAuthUri(secret, account.Email);
        return Ok(new TotpSetupDto(secret, uri, TotpService.QrPngDataUri(uri)));
    }

    // Step 2: proving one code from the authenticator app activates 2FA. The
    // code is checked against the secret read under the lock, and that same
    // secret is the one activated (a concurrent setup cannot swap it).
    [HttpPost("auth/totp/enable")]
    [EnableRateLimiting(AuthRateLimiter.Policy)]
    [ProducesResponseType<TotpStatusDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> Enable(TotpCodeRequest req, CancellationToken ct)
    {
        if (CurrentUserId is not { } userId)
            return UnauthorizedError();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var account = await LockAccountAsync(ct);
        if (account is null)
            return UnauthorizedError();
        if (account.TotpEnabled || account.TotpSecret is null)
            return Error(
                StatusCodes.Status409Conflict,
                "TOTP_NOT_PENDING",
                "Call /auth/totp/setup first (and 2FA must not be enabled yet)."
            );
        if (throttle.Admit($"totp:{userId}") is { } wait)
            return AttemptThrottle.TooMany(wait);
        if (
            !TotpService.Verify(
                vault.Read(account.Id, account.TotpSecret),
                req.Code,
                account.TotpLastStep,
                out var step
            )
        )
            return Error(
                StatusCodes.Status400BadRequest,
                "TOTP_INVALID",
                "The 6-digit code is not valid."
            );
        account.TotpEnabled = true;
        account.TotpLastStep = step;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        throttle.Reset($"totp:{userId}");
        return Ok(new TotpStatusDto(true, false));
    }

    // Disabling needs a current code from the active secret (proof of the second factor).
    [HttpPost("auth/totp/disable")]
    [EnableRateLimiting(AuthRateLimiter.Policy)]
    [ProducesResponseType<TotpStatusDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> Disable(TotpCodeRequest req, CancellationToken ct)
    {
        if (CurrentUserId is not { } userId)
            return UnauthorizedError();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var account = await LockAccountAsync(ct);
        if (account is null)
            return UnauthorizedError();
        if (!account.TotpEnabled || account.TotpSecret is null)
            return Error(
                StatusCodes.Status409Conflict,
                "TOTP_NOT_ENABLED",
                "Two-factor authentication is not enabled."
            );
        if (throttle.Admit($"totp:{userId}") is { } wait)
            return AttemptThrottle.TooMany(wait);
        if (
            !TotpService.Verify(
                vault.Read(account.Id, account.TotpSecret),
                req.Code,
                account.TotpLastStep,
                out _
            )
        )
            return Error(
                StatusCodes.Status400BadRequest,
                "TOTP_INVALID",
                "The 6-digit code is not valid."
            );
        account.TotpEnabled = false;
        account.TotpSecret = null;
        account.TotpLastStep = null;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        throttle.Reset($"totp:{userId}");
        return Ok(new TotpStatusDto(false, false));
    }

    // 401 + RFC 9470 step-up challenge: sign in again (password, and code if 2FA is on).
    private static HeaderResult ReauthRequired() =>
        new(
            Error(
                StatusCodes.Status401Unauthorized,
                "REAUTH_REQUIRED",
                $"Sign in again: changing two-factor settings needs a login from the last {SessionGuard.RecentAuthMaxAge.TotalMinutes:0} minutes."
            ),
            "WWW-Authenticate",
            $"Bearer error=\"insufficient_user_authentication\", max_age={SessionGuard.RecentAuthMaxAge.TotalSeconds:0}"
        );

    /// <summary>
    /// Inside the caller's transaction: lock the user row (serializes setup,
    /// enable, disable, refresh, logout), re-check the caller's session under
    /// that lock, then load the current account state.
    /// </summary>
    private async Task<AppUser?> LockAccountAsync(CancellationToken ct)
    {
        if (CurrentUserId is not { } id)
            return null;
        await SessionGuard.LockUserAsync(db, id, ct);
        if (!await SessionGuard.IsLiveAsync(db, User, ct))
            return null;
        return await db.Users.FirstOrDefaultAsync(u => u.Id == id, ct);
    }
}
