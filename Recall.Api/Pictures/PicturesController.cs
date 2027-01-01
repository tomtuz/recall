using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Common;
using Recall.Api.Courses;
using Recall.Api.Swagger;
using EntityTagHeaderValue = Microsoft.Net.Http.Headers.EntityTagHeaderValue;

namespace Recall.Api.Pictures;

/// <summary>Pictures in card text ("media/{id}.webp"): a WebP store named by content.</summary>
public class PicturesController(RecallDbContext db) : ApiControllerBase
{
    // Keep only the bounded still frame, alpha and RGB colour profile.
    [HttpPost("media")]
    [RawBody("image/webp")]
    [AccountBudget("Upload", 300)]
    [ProducesResponseType<MediaDto>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status413PayloadTooLarge)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status415UnsupportedMediaType)]
    public async Task<IActionResult> Upload(CancellationToken ct)
    {
        var userId = CurrentUserId;
        if (userId is null)
            return UnauthorizedError();
        if (
            !string.Equals(
                Request.ContentType?.Split(';')[0].Trim(),
                "image/webp",
                StringComparison.OrdinalIgnoreCase
            )
        )
            return Error(
                StatusCodes.Status415UnsupportedMediaType,
                "UNSUPPORTED_MEDIA_TYPE",
                "Pictures are sent as image/webp."
            );
        if (Request.ContentLength > PictureCodec.MaxMediaBytes)
            return TooLarge();

        using var buffer = new MemoryStream();
        await Request.Body.CopyToAsync(buffer, ct);
        if (buffer.Length > PictureCodec.MaxMediaBytes)
            return TooLarge();
        var bytes = buffer.ToArray();
        var status = PictureCodec.Clean(bytes, out var output);
        if (status == PictureCodec.Result.TooLarge)
            return TooLarge();
        if (status != PictureCodec.Result.Ok)
            return ValidationError("Body", "Send one valid still WebP picture.");
        var quota = new PictureQuota(
            db,
            userId.Value,
            HttpContext.RequestServices.GetRequiredService<IConfiguration>()
        );
        await using var tx = await quota.BeginAsync(ct);
        var id = await PictureAccess.StoreAsync(db, userId.Value, bytes, output, ct);
        if (id != null && !await quota.AcceptAsync(tx, ct, id))
            return PictureQuota.Full();
        return id is null
            ? ConflictError("A different picture already uses this identifier.")
            : Created($"{PictureAccess.Path}/{id}.webp", new MediaDto($"media/{id}.webp"));
    }

    [HttpGet("media/{file}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status304NotModified)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Get(string file, bool? uploaded, CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        Response.Headers["Cross-Origin-Resource-Policy"] = "same-origin";
        var id = file.EndsWith(".webp", StringComparison.Ordinal) ? file[..^5] : file;
        if (id.Length != 12 || !id.All(char.IsAsciiHexDigitLower))
            return NotFoundError("Media", file);
        var viewer = await PictureAccess.ViewerAsync(HttpContext, db, ct);
        var grants = db.PictureGrants.Where(g => g.MediaId == id);
        // PostgreSQL maintains this expression index even for writes by an older app.
        var courses = db
            .Cards.FromSqlInterpolated(
                $"""
                SELECT * FROM "Cards"
                WHERE recall_picture_ids("Question", "Answer", "Hint") @> ARRAY[{id}]::text[]
                """
            )
            .Select(c => c.Topic.Course)
            .Where(c => c.Visibility == CourseVisibility.Public || c.OwnerId == viewer.Id);
        var picture = db.Media.Where(m => m.Id == id);
        if (uploaded == true || !viewer.Admin)
        {
            picture = picture.Where(m =>
                (viewer.Id != null && m.OwnerId == viewer.Id)
                || (viewer.Id != null && grants.Any(g => g.UserId == viewer.Id))
                || (
                    uploaded != true
                    && courses.Any(c =>
                        c.OwnerId == m.OwnerId
                        || grants.Any(g => g.CourseId == c.Id || g.UserId == c.OwnerId)
                    )
                )
            );
        }
        // Never answer a validator before checking the current grants. For a cache hit
        // PostgreSQL need only return the version, without reading the picture bytes.
        var validators = Request.GetTypedHeaders().IfNoneMatch;
        if (validators is { Count: > 0 })
        {
            var version = await picture
                .Select(m => new { m.CreatedAt, Cleaned = m.SourceHash != null })
                .SingleOrDefaultAsync(ct);
            if (version == null)
                return NotFoundError("Media", file);
            var current = Tag(version.CreatedAt, version.Cleaned);
            if (
                validators.Any(v =>
                    v.Equals(EntityTagHeaderValue.Any)
                    || v.Compare(current, useStrongComparison: false)
                )
            )
            {
                Cache(current);
                return StatusCode(StatusCodes.Status304NotModified);
            }
        }
        var image = await picture
            .Select(m => new
            {
                m.CreatedAt,
                Cleaned = m.SourceHash != null,
                m.Bytes,
            })
            .SingleOrDefaultAsync(ct);
        if (image == null)
            return NotFoundError("Media", file);
        Cache(Tag(image.CreatedAt, image.Cleaned));
        return File(image.Bytes, "image/webp");

        // The only in-place change permitted by StoreAsync is the first cleanup of a legacy row.
        EntityTagHeaderValue Tag(DateTime created, bool cleaned) =>
            new($"\"{id}-{created.Ticks:x}-{(cleaned ? 1 : 0)}\"");

        void Cache(EntityTagHeaderValue tag)
        {
            Response.Headers.CacheControl = "private, no-cache";
            Response.GetTypedHeaders().ETag = tag;
        }
    }

    private static ObjectResult TooLarge() =>
        Error(
            StatusCodes.Status413PayloadTooLarge,
            "PAYLOAD_TOO_LARGE",
            "Use at most 4 MiB, 4096 per side, 4194304 pixels and a 64 KiB RGB profile."
        );
}
