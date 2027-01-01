using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Auth;
using Recall.Api.Common;

namespace Recall.Api.Account;

/// <summary>The signed-in user's own profile: read it, change the display name and icon, choose
/// about diagnostics. Email and role are not editable here (an email change would need
/// verification).</summary>
public class ProfileController(RecallDbContext db) : ApiControllerBase
{
    [HttpGet("me")]
    [ProducesResponseType<ProfileDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        var account = await FindAccountAsync(ct);
        return account is null ? UnauthorizedError() : Ok(await ToDtoAsync(account, ct));
    }

    [HttpPatch("me")]
    [ProducesResponseType<ProfileDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Update(ProfileUpdateRequest req, CancellationToken ct)
    {
        var account = await FindAccountAsync(ct);
        if (account is null)
            return UnauthorizedError();

        var error = Validation.CheckOptionalTitle(req.DisplayName, 100, "DisplayName");
        if (error != null)
            return ValidationError("Body", error);
        error = Validation.CheckIcon(req.Icon);
        if (error != null)
            return ValidationError("Body", error);
        // Whoever has such a name already can still save the rest of the profile.
        if (
            req.DisplayName is { } name
            && name.Trim() != account.DisplayName
            && DisplayNames.Reserved(name)
        )
            return DisplayNames.Refusal();
        if (req.DisplayName is not null)
            account.DisplayName = req.DisplayName.Trim();
        if (req.Icon is not null)
            account.Icon = req.Icon == "" ? null : req.Icon;

        await db.SaveChangesAsync(ct);
        return Ok(await ToDtoAsync(account, ct));
    }

    // GET /library tells the page what was chosen.
    [HttpPut("me/diagnostics")]
    [ProducesResponseType<DiagnosticsChoiceDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> ChooseDiagnostics(
        DiagnosticsChoiceDto req,
        CancellationToken ct
    )
    {
        var userId = CurrentUserId;
        var saved = userId is null
            ? 0
            : await db
                .Users.Where(u => u.Id == userId)
                .ExecuteUpdateAsync(u => u.SetProperty(x => x.ShareDiagnostics, req.Share), ct);
        return saved == 0 ? UnauthorizedError() : Ok(req);
    }

    private async Task<AppUser?> FindAccountAsync(CancellationToken ct) =>
        CurrentUserId is { } id ? await db.Users.FirstOrDefaultAsync(u => u.Id == id, ct) : null;

    private async Task<ProfileDto> ToDtoAsync(AppUser u, CancellationToken ct) =>
        new(
            u.Id,
            u.Email,
            u.DisplayName,
            u.Role,
            u.CreatedAt,
            await db.Courses.CountAsync(c => c.OwnerId == u.Id, ct),
            u.TotpEnabled,
            u.Icon
        );
}
