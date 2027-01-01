using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Auth;
using Recall.Api.Common;

namespace Recall.Api.Recovery;

public sealed class PasswordLinks(
    RecallDbContext db,
    TimeProvider clock,
    PasswordHasher hasher,
    TotpVault vault,
    AttemptThrottle attempts
)
{
    private static readonly TimeSpan Life = TimeSpan.FromMinutes(20);

    internal static ObjectResult InvalidLink() =>
        ApiErrors.Create(
            400,
            "INVALID_RESET_LINK",
            "This link is no longer available. Ask the administrator for a new one."
        );

    internal static readonly TimeSpan Retention = TimeSpan.FromDays(30);

    // Caller holds the user's row lock until commit. A null issuer denotes the server console.
    internal async Task<string> IssueAsync(int id, int? issuer, CancellationToken ct)
    {
        var token = PasswordLinkToken.Create();
        var digest = PasswordLinkToken.Hash(token);
        var now = clock.GetUtcNow().UtcDateTime;
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            UPDATE "PasswordLinks" SET "Digest" = NULL
              WHERE "UserId" = {id} AND "Digest" IS NOT NULL;
            INSERT INTO "PasswordLinks" ("UserId", "IssuerId", "Digest", "IssuedAt")
              VALUES ({id}, {issuer}, {digest}, {now});
            """,
            ct
        );
        return token;
    }

    internal async Task<int> FindAsync(string? token, CancellationToken ct)
    {
        if (!PasswordLinkToken.IsWellFormed(token))
            return 0;
        var digest = PasswordLinkToken.Hash(token!);
        var now = clock.GetUtcNow().UtcDateTime;
        return await db
            .Database.SqlQuery<int>(
                $"""
                SELECT l."UserId" AS "Value" FROM "PasswordLinks" l
                JOIN "Users" u ON u."Id" = l."UserId"
                WHERE l."Digest" = {digest} AND l."UsedAt" IS NULL
                  AND l."IssuedAt" > {now - Life} AND l."IssuedAt" <= {now}
                  AND (l."IssuerId" IS NULL OR u."Role" <> 'Administrator')
                """
            )
            .SingleOrDefaultAsync(ct);
    }

    internal async Task<IActionResult?> ConsumeAsync(
        PasswordResetRequest form,
        CancellationToken ct
    )
    {
        var id = await FindAsync(form.Token, ct);
        if (id == 0)
            return InvalidLink();
        if (PasswordHasher.CheckNew(form.NewPassword) is { } problem)
            return ApiErrors.Validation("Password", problem);
        if (form.NewPassword != form.ConfirmPassword)
            return ApiErrors.Validation("ConfirmPassword", "Enter the same password twice.");

        var budget = $"link:{id}";
        if (attempts.Admit(budget) is { } wait)
            return AttemptThrottle.TooMany(wait);
        var digest = PasswordLinkToken.Hash(form.Token!);
        var passwordHash = hasher.Hash(form.NewPassword!);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await SessionGuard.LockUserAsync(db, id, ct);
        var now = clock.GetUtcNow().UtcDateTime;
        var claimed = await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            UPDATE "PasswordLinks" l SET "Digest" = NULL, "UsedAt" = {now}
            FROM "Users" u WHERE u."Id" = {id} AND l."UserId" = u."Id"
              AND l."Digest" = {digest} AND l."UsedAt" IS NULL
              AND l."IssuedAt" > {now - Life} AND l."IssuedAt" <= {now}
              AND (l."IssuerId" IS NULL OR u."Role" <> 'Administrator')
            """,
            ct
        );
        if (claimed != 1)
            return InvalidLink();
        var user = await db.Users.SingleAsync(u => u.Id == id, ct);
        if (await LoginTotp.CheckAsync(db, vault, user, form.TotpCode, ct) is { } refusal)
            return refusal;
        user.PasswordHash = passwordHash;
        await db.SaveChangesAsync(ct);
        await db
            .RefreshTokens.Where(t => t.UserId == id && t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, now), ct);
        await tx.CommitAsync(ct);
        attempts.Reset(budget);
        return null;
    }

    public async Task<int> ConsoleAsync()
    {
        Console.Error.Write("Site origin (HTTPS, without the private invitation): ");
        if (
            !Uri.TryCreate(Console.ReadLine(), UriKind.Absolute, out var site)
            || site.Scheme != Uri.UriSchemeHttps
            || site.UserInfo != ""
            || site.PathAndQuery != "/"
            || site.Fragment != ""
        )
            return 2;
        Console.Error.Write("Account email: ");
        var email = Console.ReadLine()?.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(email))
            return 2;
        await using var tx = await db.Database.BeginTransactionAsync();
        var id = await db
            .Users.Where(u => u.Email == email)
            .Select(u => u.Id)
            .SingleOrDefaultAsync();
        if (id == 0)
            return 1;
        await SessionGuard.LockUserAsync(db, id);
        if (!await db.Users.AnyAsync(u => u.Id == id && u.Email == email))
            return 1;
        var token = await IssueAsync(id, null, CancellationToken.None);
        await tx.CommitAsync();
        Console.WriteLine(new Uri(site, $"/new-password#token={token}").AbsoluteUri);
        return 0;
    }

    public Task PruneAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        return db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            DELETE FROM "PasswordLinks" WHERE "IssuedAt" <= {now - Retention};
            UPDATE "PasswordLinks" SET "Digest" = NULL
              WHERE "Digest" IS NOT NULL AND "IssuedAt" <= {now - Life};
            """,
            ct
        );
    }
}

internal sealed class PasswordLinkCleanup(
    IServiceScopeFactory scopes,
    ILogger<PasswordLinkCleanup> log
) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1));
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<PasswordLinks>().PruneAsync(ct);
            }
            catch (Exception) when (!ct.IsCancellationRequested)
            {
                log.LogWarning("Password link cleanup failed. Retrying in one minute.");
            }
        } while (await timer.WaitForNextTickAsync(ct));
    }
}
