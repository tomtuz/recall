using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Recall.Api.Common;

namespace Recall.Api.Pictures;

public sealed class PictureQuota(RecallDbContext db, int owner, IConfiguration settings)
{
    public const string Message =
        "Your picture storage is full. Remove unused pictures from your cards or use smaller pictures.";

    public static Microsoft.AspNetCore.Mvc.ObjectResult Full() =>
        ApiErrors.Create(409, "PICTURE_QUOTA", Message);

    private long previousCount;
    private long previousBytes;

    private async Task<(long Count, long Bytes)> UsageAsync(CancellationToken ct)
    {
        var sizes = await db
            .Database.SqlQuery<int>(
                $"""
                SELECT octet_length("Bytes") AS "Value" FROM "Media" WHERE "Id" IN (
                    SELECT "Id" FROM recall_used_pictures WHERE "OwnerId" = {owner}
                    UNION ALL SELECT "MediaId" FROM "PictureReservations"
                    WHERE "UserId" = {owner} AND "Expires" > now()
                )
                """
            )
            .ToListAsync(ct);
        return (sizes.Count, sizes.Sum(size => (long)size));
    }

    // Keep the lock until both the write and the check are committed. A card move
    // already owns a transaction. The sweeper takes the exclusive form of the first lock.
    public async Task<IDbContextTransaction?> BeginAsync(CancellationToken ct)
    {
        var tx =
            db.Database.CurrentTransaction == null
                ? await db.Database.BeginTransactionAsync(ct)
                : null;
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT pg_advisory_xact_lock_shared(824011), pg_advisory_xact_lock(824011, {owner})",
                ct
            );
            (previousCount, previousBytes) = await UsageAsync(ct);
            return tx;
        }
        catch
        {
            if (tx != null)
                await tx.DisposeAsync();
            throw;
        }
    }

    public async Task<bool> AcceptAsync(
        IDbContextTransaction? tx,
        CancellationToken ct,
        string? upload = null
    )
    {
        if (upload != null)
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"""
                INSERT INTO "PictureReservations" VALUES ({owner}, {upload}, now() + interval '1 day')
                ON CONFLICT ("UserId", "MediaId") DO UPDATE SET "Expires" = excluded."Expires"
                """,
                ct
            );

        var admin = await db.Users.AnyAsync(u => u.Id == owner && u.Role == "Administrator", ct);
        var prefix = admin ? "Pictures:Admin" : "Pictures:";
        var count = Math.Max(previousCount, settings.GetValue<int>(prefix + "MaxCount"));
        var bytes = Math.Max(previousBytes, settings.GetValue<long>(prefix + "MaxBytes"));
        var fits = await db
            .Database.SqlQuery<bool>(
                $"""
                WITH used AS MATERIALIZED (
                    SELECT "Id" FROM recall_used_pictures WHERE "OwnerId" = {owner}
                ), attached AS (
                    DELETE FROM "PictureReservations" WHERE "UserId" = {owner}
                    AND "MediaId" IN (SELECT "Id" FROM used)
                )
                SELECT count(*) <= {count} AND coalesce(sum(octet_length("Bytes")), 0) <= {bytes} AS "Value"
                FROM "Media" WHERE "Id" IN (
                    SELECT "Id" FROM used UNION ALL
                    SELECT "MediaId" FROM "PictureReservations"
                    WHERE "UserId" = {owner} AND "Expires" > now()
                )
                """
            )
            .ToListAsync(ct);
        if (!fits.Single())
            return false;
        if (tx != null)
            await tx.CommitAsync(ct);
        return true;
    }

    public static async Task SweepAsync(RecallDbContext db, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(824011)", ct);
        await db.Database.ExecuteSqlRawAsync(
            """
            DELETE FROM "PictureReservations" WHERE "Expires" <= now();
            WITH unused AS MATERIALIZED (
                SELECT "Id" FROM "Media"
                EXCEPT SELECT "MediaId" FROM "PictureReservations"
                EXCEPT SELECT id FROM recall_picture_mentions
            ), reset AS (
                DELETE FROM "UnusedPictures" WHERE "Id" NOT IN (SELECT "Id" FROM unused)
            ), marked AS (
                INSERT INTO "UnusedPictures" ("Id") SELECT "Id" FROM unused ON CONFLICT DO NOTHING
            )
            DELETE FROM "Media" WHERE "Id" IN (
                SELECT "Id" FROM "UnusedPictures" JOIN unused USING ("Id")
                WHERE "Since" <= now() - interval '24 hours'
            );
            """,
            ct
        );
        await tx.CommitAsync(ct);
    }
}

internal sealed class PictureCleanup(IServiceScopeFactory scopes, ILogger<PictureCleanup> log)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(10));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<RecallDbContext>();
                await PictureQuota.SweepAsync(db, stoppingToken);
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                log.LogError(ex, "Picture cleanup failed. Retrying on the next sweep.");
            }
        }
    }
}
