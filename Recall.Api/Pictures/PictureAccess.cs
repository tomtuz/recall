using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Common;
using Recall.Api.Courses;

namespace Recall.Api.Pictures;

public static class PictureAccess
{
    private const string Cookie = "recall_picture";
    public const string Path = "/api/v1/media";
    private static readonly Regex References = new(
        @"media/([a-f0-9]{12})\.webp",
        RegexOptions.CultureInvariant
    );

    // Image elements cannot set a bearer header. This ticket identifies a family only here, never on a write.
    private static PictureTicket Tickets(HttpContext http) =>
        http.RequestServices.GetRequiredService<PictureTicket>();

    public static void Set(HttpContext http, Guid family, DateTimeOffset expires, bool secure) =>
        http.Response.Cookies.Append(
            Cookie,
            Tickets(http).Create(family, expires),
            new CookieOptions
            {
                Path = Path,
                HttpOnly = true,
                Secure = secure,
                SameSite = SameSiteMode.Strict,
                Expires = expires,
            }
        );

    public static void Clear(HttpContext http) =>
        http.Response.Cookies.Delete(
            Cookie,
            new CookieOptions
            {
                Path = Path,
                HttpOnly = true,
                SameSite = SameSiteMode.Strict,
            }
        );

    /// <summary>Who asks for a picture: the bearer, or the picture ticket of a live
    /// session.</summary>
    public static async Task<(int? Id, bool Admin)> ViewerAsync(
        HttpContext http,
        RecallDbContext db,
        CancellationToken ct
    )
    {
        if (http.Request.Headers.ContainsKey("Authorization"))
            return (http.User.UserId(), http.User.IsAdmin());
        if (
            !http.Request.Cookies.TryGetValue(Cookie, out var ticket)
            || !Tickets(http).TryRead(ticket, out var family)
        )
            return default;
        var user = await db
            .RefreshTokens.AsNoTracking()
            .Where(t =>
                t.FamilyId == family && t.RevokedAt == null && t.ExpiresAt > DateTime.UtcNow
            )
            .Select(t => new { t.UserId, t.User.Role })
            .FirstOrDefaultAsync(ct);
        return user == null ? default : (user.UserId, user.Role == "Administrator");
    }

    // Persist grants in the same SaveChanges as the copied course. Never trust a bare path in another user's text.
    public static async Task CopyAsync(
        RecallDbContext db,
        Course source,
        Course copy,
        CancellationToken ct
    )
    {
        var ids = source
            .Topics.SelectMany(t => t.Cards)
            .SelectMany(c => new[] { c.Question, c.Answer, c.Hint ?? "" })
            .SelectMany(value => References.Matches(value).Select(m => m.Groups[1].Value))
            .Distinct()
            .ToArray();
        if (ids.Length == 0)
            return;
        var allowed = await db
            .Media.Where(m =>
                ids.Contains(m.Id)
                && (
                    m.OwnerId == source.OwnerId
                    || db.PictureGrants.Any(g =>
                        g.MediaId == m.Id && (g.CourseId == source.Id || g.UserId == source.OwnerId)
                    )
                )
            )
            .Select(m => m.Id)
            .ToListAsync(ct);
        foreach (var id in allowed)
            db.PictureGrants.Add(new PictureGrant { MediaId = id, Course = copy });
    }

    // Moderators can attach their own uploads to another user's course. Check only fields they explicitly wrote.
    public static async Task AttachAsync(
        RecallDbContext db,
        int editor,
        Course course,
        IEnumerable<string?> fields,
        CancellationToken ct
    )
    {
        if (editor == course.OwnerId)
            return;
        var ids = fields
            .SelectMany(field => References.Matches(field ?? "").Select(m => m.Groups[1].Value))
            .Distinct()
            .ToArray();
        if (ids.Length == 0)
            return;
        var added = await db
            .Media.Where(m =>
                ids.Contains(m.Id)
                && (
                    m.OwnerId == editor
                    || db.PictureGrants.Any(g => g.UserId == editor && g.MediaId == m.Id)
                )
                && !db.PictureGrants.Any(g => g.CourseId == course.Id && g.MediaId == m.Id)
            )
            .Select(m => m.Id)
            .ToListAsync(ct);
        foreach (var id in added)
            db.PictureGrants.Add(new PictureGrant { MediaId = id, Course = course });
    }

    /// <summary>Stores a cleaned picture and answers its id, or null when another picture has
    /// this id.</summary>
    public static async Task<string?> StoreAsync(
        RecallDbContext db,
        int owner,
        byte[] input,
        byte[] output,
        CancellationToken ct
    )
    {
        var digest = SHA256.HashData(input);
        var id = Convert.ToHexStringLower(digest.AsSpan(0, 6));
        // The importer's file names are hashes of the source. Never grant a second uploader by short id alone.
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            INSERT INTO "Media" ("Id","OwnerId","Bytes","SourceHash","CreatedAt")
            VALUES ({id},{owner},{output},{digest},{DateTime.UtcNow}) ON CONFLICT ("Id") DO NOTHING
            """,
            ct
        );
        // A retained copy may have no uploader. Do not materialize a null owner as a user.
        var media = await db
            .Media.Where(m => m.Id == id)
            .Select(m => new
            {
                m.Bytes,
                m.SourceHash,
                Own = m.OwnerId == owner ? 1 : 0,
            })
            .SingleAsync(ct);
        if (!digest.SequenceEqual(media.SourceHash ?? SHA256.HashData(media.Bytes)))
            return null;
        if (media.SourceHash == null)
        {
            await db
                .Media.Where(m => m.Id == id && m.SourceHash == null)
                .ExecuteUpdateAsync(
                    set =>
                        set.SetProperty(m => m.SourceHash, digest)
                            .SetProperty(m => m.Bytes, output),
                    ct
                );
        }
        if (media.Own == 0)
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"""
                INSERT INTO "PictureGrants" ("MediaId","UserId") VALUES ({id},{owner}) ON CONFLICT DO NOTHING
                """,
                ct
            );
        return id;
    }
}
