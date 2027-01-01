using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Cards;
using Recall.Api.Common;
using Recall.Api.Pictures;
using Recall.Api.Topics;

namespace Recall.Api.Courses;

/// <summary>Courses: list, read, change, and the personal copy of a public one.</summary>
public class CoursesController(RecallDbContext db) : ApiControllerBase
{
    [HttpGet("courses")]
    [AccountBudget("Search", 120, "search")]
    [ProducesResponseType<ListResponse<CourseDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> List(
        int? page,
        int? pageSize,
        string? search,
        string? visibility,
        string? sort,
        string? scope,
        CancellationToken ct
    )
    {
        if (visibility is not null and not ("public" or "private"))
            return ValidationError("visibility", "Use 'public' or 'private'.");
        if (sort is not null and not ("title" or "-title" or "code"))
            return ValidationError("sort", "Use 'title', '-title' or 'code'.");
        if (scope is not null and not ("mine" or "others"))
            return ValidationError("scope", "Use 'mine' or 'others'.");
        var userId = CurrentUserId;
        if (PageRequest.Validate(page, pageSize) is { } badPage)
            return ValidationError(badPage.Field, badPage.Message);
        var paging = PageRequest.From(page, pageSize);
        var query = db.Courses.Include(c => c.Owner).VisibleTo(User);

        if (!string.IsNullOrWhiteSpace(search))
            query = query.Where(c =>
                c.Title.ToLower().Contains(search.ToLower())
                || c.Code.ToLower().Contains(search.ToLower())
            );
        if (visibility == "public")
            query = query.Where(c => c.Visibility == CourseVisibility.Public);
        // Apply the filter to the already-authorized query: guests get an empty
        // private list, contributors their own, admins all private courses.
        if (visibility == "private")
            query = query.Where(c => c.Visibility == CourseVisibility.Private);
        // "mine": courses the caller owns (none for a guest); "others": every other course the caller may see.
        if (scope == "mine")
            query = query.Where(c => c.OwnerId == userId);
        else if (scope == "others" && userId is not null)
            query = query.Where(c => c.OwnerId != userId);

        query = sort switch
        {
            "title" => query.OrderBy(c => c.Title).ThenBy(c => c.Id),
            "-title" => query.OrderByDescending(c => c.Title).ThenBy(c => c.Id),
            "code" => query.OrderBy(c => c.Code).ThenBy(c => c.Id),
            _ => query.OrderByDescending(c => c.CreatedAt).ThenBy(c => c.Id),
        };

        var total = await query.CountAsync(ct);
        var items = await query.Skip(paging.Offset).Take(paging.Size).ToListAsync(ct);

        var filters = "";
        if (!string.IsNullOrWhiteSpace(search))
            filters += $"&search={Uri.EscapeDataString(search)}";
        if (visibility is not null)
            filters += $"&visibility={visibility}";
        if (scope is not null)
            filters += $"&scope={scope}";
        if (sort is not null)
            filters += $"&sort={sort}";

        return Ok(
            paging.ToResponse(
                [.. items.Select(c => c.ToDto())],
                total,
                "/api/v1/courses",
                filters,
                withFirst: true,
                createHref: "/api/v1/courses"
            )
        );
    }

    [HttpPost("courses")]
    [ProducesResponseType<CourseDto>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Create(CourseCreateRequest req, CancellationToken ct)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var error =
            Validation.CheckTitle(req.Title, 200, "Title")
            ?? Validation.CheckOptionalText(req.Description, 2000, "Description")
            ?? Validation.CheckIcon(req.Icon);
        if (error != null)
            return ValidationError("Body", error);
        if (req.Visibility is not null)
        {
            var visibilityError = Validation.CheckVisibility(req.Visibility);
            if (visibilityError != null)
                return ValidationError("Body", visibilityError);
        }

        var course = new Course
        {
            Title = req.Title.Trim(),
            Description = req.Description?.Trim() ?? "",
            Visibility =
                req.Visibility == "Public" ? CourseVisibility.Public : CourseVisibility.Private,
            OwnerId = CurrentUserId!.Value,
            Owner = null!,
            Icon = string.IsNullOrEmpty(req.Icon) ? null : req.Icon,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow,
        };
        db.Courses.Add(course);
        await db.Entry(course).Reference(c => c.Owner).LoadAsync(ct);
        await CourseCodes.SaveNewAsync(db, ct: ct);

        return Created($"/api/v1/courses/{course.Id}", course.ToDto());
    }

    [HttpGet("courses/{id:int}")]
    [ProducesResponseType<CourseDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Get(int id, CancellationToken ct)
    {
        var course = await db
            .Courses.Include(c => c.Owner)
            .VisibleTo(User)
            .FirstOrDefaultAsync(c => c.Id == id, ct);
        return course is null ? NotFoundError("Course", id) : Ok(course.ToDto());
    }

    [HttpPatch("courses/{id:int}")]
    [ProducesResponseType<CourseDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Update(int id, CourseUpdateRequest req, CancellationToken ct)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var course = await db
            .Courses.Include(c => c.Owner)
            .FirstOrDefaultAsync(c => c.Id == id, ct);
        if (course is null)
            return NotFoundError("Course", id);
        if (!course.IsEditableBy(User))
            return Deny(course, "Course", id);
        if (req.Promoted is not null && !IsAdmin)
            return ApiErrors.AdministratorsOnly();

        var patchError =
            Validation.CheckOptionalTitle(req.Title, 200, "Title")
            ?? Validation.CheckOptionalText(req.Description, 2000, "Description")
            ?? Validation.CheckVisibility(req.Visibility)
            ?? Validation.CheckIcon(req.Icon);
        if (patchError != null)
            return ValidationError("Body", patchError);

        var visibility = req.Visibility ?? course.Visibility.ToString();
        if (req.Promoted == true && visibility != "Public")
            return ValidationError("promoted", "Only a public course can be promoted.");

        if (req.Title is not null)
            course.Title = req.Title.Trim();
        if (req.Description is not null)
            course.Description = req.Description.Trim();
        if (req.Visibility is not null)
            course.Visibility =
                req.Visibility == "Public" ? CourseVisibility.Public : CourseVisibility.Private;
        if (req.Icon is not null)
            course.Icon = req.Icon == "" ? null : req.Icon;
        course.Promoted =
            course.Visibility == CourseVisibility.Public && (req.Promoted ?? course.Promoted);
        db.ChangeTracker.DetectChanges();
        if (db.Entry(course).State == EntityState.Modified)
            course.UpdatedAt = DateTime.UtcNow;

        db.MarkAdminChange(User, course);
        await db.SaveChangesAsync(ct);
        return Ok(course.ToDto());
    }

    [HttpDelete("courses/{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var course = await db
            .Courses.AsNoTracking()
            .Include(c => c.Topics)
            .FirstOrDefaultAsync(c => c.Id == id, ct);
        if (course is null)
            return NotFoundError("Course", id);
        if (!course.IsEditableBy(User))
            return Deny(course, "Course", id);
        if (course.Topics.Count > 0)
            return ConflictError(
                "Course has topics and cannot be deleted. Delete the topics first."
            );

        db.Courses.Remove(course);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    // "Add to my courses": a private copy of every topic and card, owned by the caller,
    // with fresh review state (progress is personal and never copied).
    [HttpPost("courses/{id:int}/copy")]
    [ProducesResponseType<CourseDto>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Copy(int id, CancellationToken ct)
    {
        var userId = CurrentUserId;
        if (userId is null)
            return UnauthorizedError();

        // Moderation rights do not include making a personal copy of private material.
        var source = await db
            .Courses.AsNoTracking()
            .Where(c => c.OwnerId == userId || c.Visibility == CourseVisibility.Public)
            .Include(c => c.Topics)
                .ThenInclude(t => t.Cards)
            .FirstOrDefaultAsync(c => c.Id == id, ct);
        if (source is null)
            return NotFoundError("Course", id);
        if (source.OwnerId == userId)
            return ConflictError("This course is already yours.");
        if (await db.Courses.AnyAsync(c => c.OwnerId == userId && c.CopiedFromId == id, ct))
            return ConflictError("You already have a copy of this course.");

        var now = DateTime.UtcNow;
        var copy = new Course
        {
            Title = source.Title,
            Description = source.Description,
            Visibility = CourseVisibility.Private,
            OwnerId = userId.Value,
            CopiedFromId = id,
            Icon = source.Icon,
            CreatedAt = now,
            UpdatedAt = now,
            Topics = source
                .Topics.OrderBy(t => t.Position)
                .Select(t => new Topic
                {
                    Title = t.Title,
                    Summary = t.Summary,
                    Position = t.Position,
                    CreatedAt = now,
                    UpdatedAt = now,
                    Cards = t
                        .Cards.OrderBy(k => k.Id)
                        .Select(k => new Card
                        {
                            Question = k.Question,
                            Answer = k.Answer,
                            Hint = k.Hint,
                            Difficulty = k.Difficulty,
                            Tags = k.Tags,
                            CreatedAt = now,
                            UpdatedAt = now,
                        })
                        .ToList(),
                })
                .ToList(),
        };
        db.Courses.Add(copy);
        var quota = new PictureQuota(
            db,
            copy.OwnerId,
            HttpContext.RequestServices.GetRequiredService<IConfiguration>()
        );
        await using var pictures = await quota.BeginAsync(ct);
        await PictureAccess.CopyAsync(db, source, copy, ct);
        try
        {
            await CourseCodes.SaveNewAsync(db, ct: ct);
        }
        catch (DbUpdateException ex)
            when (ex.InnerException is Npgsql.PostgresException { SqlState: "23505" })
        {
            // A concurrent copy won the unique (OwnerId, CopiedFromId) index.
            return ConflictError("You already have a copy of this course.");
        }
        if (!await quota.AcceptAsync(pictures, ct))
            return PictureQuota.Full();
        await db.Entry(copy).Reference(c => c.Owner).LoadAsync(ct);
        return Created($"/api/v1/courses/{copy.Id}", copy.ToDto());
    }
}
