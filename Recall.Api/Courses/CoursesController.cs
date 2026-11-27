using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Common;
using Recall.Api.Data;

namespace Recall.Api.Courses;

public class CoursesController(RecallDbContext db) : ApiControllerBase
{
    [HttpGet("courses")]
    [ProducesResponseType<ListResponse<CourseDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> List(
        int? page,
        int? pageSize,
        string? search,
        string? visibility,
        string? sort
    )
    {
        // Unknown filter or sort values are client errors, not a silent fallback.
        visibility = visibility?.ToLowerInvariant();
        if (visibility is not null and not ("public" or "private"))
            return ValidationError(
                "visibility",
                "Visibility filter must be 'public' or 'private'."
            );
        if (sort is not null && !Validation.CourseSorts.Contains(sort))
            return ValidationError(
                "sort",
                $"Sort must be one of: {string.Join(", ", Validation.CourseSorts)}."
            );

        var query = db.Courses.Include(c => c.Owner).VisibleTo(User);
        if (!string.IsNullOrWhiteSpace(search))
            query = query.Where(c =>
                c.Title.ToLower().Contains(search.ToLower())
                || c.Code.ToLower().Contains(search.ToLower())
            );
        // The filter narrows the already-authorized query: guests get an empty private
        // list, contributors their own, admins all private courses.
        if (visibility == "public")
            query = query.Where(c => c.Visibility == CourseVisibility.Public);
        if (visibility == "private")
            query = query.Where(c => c.Visibility == CourseVisibility.Private);

        query = sort switch
        {
            "title" => query.OrderBy(c => c.Title).ThenBy(c => c.Id),
            "-title" => query.OrderByDescending(c => c.Title).ThenBy(c => c.Id),
            "code" => query.OrderBy(c => c.Code).ThenBy(c => c.Id),
            _ => query.OrderByDescending(c => c.CreatedAt).ThenBy(c => c.Id),
        };

        if (PageRequest.Validate(page, pageSize) is { } badPage)
            return ValidationError(badPage.Field, badPage.Message);

        var paging = PageRequest.From(page, pageSize);
        var total = await query.CountAsync();
        var items = await query.Skip(paging.Offset).Take(paging.Size).ToListAsync();

        var filters = "";
        if (!string.IsNullOrWhiteSpace(search))
            filters += $"&search={Uri.EscapeDataString(search)}";
        if (visibility is not null)
            filters += $"&visibility={visibility}";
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
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Create(CourseCreateRequest req)
    {
        if (CurrentUserId is not { } userId)
            return UnauthorizedError();

        var error =
            Validation.CheckTitle(req.Title, 200, "Title")
            ?? Validation.CheckTitle(req.Code, 30, "Code")
            ?? Validation.CheckOptionalText(req.Description, 2000, "Description")
            ?? Validation.CheckVisibility(req.Visibility);
        if (error != null)
            return ValidationError("Body", error);

        var now = DateTime.UtcNow;
        var course = new Course
        {
            Code = req.Code.Trim(),
            Title = req.Title.Trim(),
            Description = req.Description?.Trim() ?? "",
            Visibility =
                req.Visibility == "Public" ? CourseVisibility.Public : CourseVisibility.Private,
            OwnerId = userId,
            CreatedAt = now,
            UpdatedAt = now,
        };
        db.Courses.Add(course);
        await db.Entry(course).Reference(c => c.Owner).LoadAsync();
        await db.SaveChangesAsync();

        return Created($"/api/v1/courses/{course.Id}", course.ToDto());
    }

    [HttpGet("courses/{id:int}")]
    [ProducesResponseType<CourseDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Get(int id)
    {
        var course = await db
            .Courses.Include(c => c.Owner)
            .VisibleTo(User)
            .FirstOrDefaultAsync(c => c.Id == id);
        return course is null ? NotFoundError("Course", id) : Ok(course.ToDto());
    }

    [HttpPatch("courses/{id:int}")]
    [ProducesResponseType<CourseDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Update(int id, CourseUpdateRequest req)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var course = await db.Courses.Include(c => c.Owner).FirstOrDefaultAsync(c => c.Id == id);
        if (course is null)
            return NotFoundError("Course", id);
        if (!course.IsEditableBy(User))
            return Deny(course, "Course", id);

        var error =
            Validation.CheckOptionalTitle(req.Title, 200, "Title")
            ?? Validation.CheckOptionalTitle(req.Code, 30, "Code")
            ?? Validation.CheckOptionalText(req.Description, 2000, "Description")
            ?? Validation.CheckVisibility(req.Visibility);
        if (error != null)
            return ValidationError("Body", error);

        if (req.Title is not null)
            course.Title = req.Title.Trim();
        if (req.Description is not null)
            course.Description = req.Description.Trim();
        if (req.Code is not null)
            course.Code = req.Code.Trim();
        if (req.Visibility is not null)
            course.Visibility =
                req.Visibility == "Public" ? CourseVisibility.Public : CourseVisibility.Private;
        course.UpdatedAt = DateTime.UtcNow;

        await db.SaveChangesAsync();
        return Ok(course.ToDto());
    }

    [HttpDelete("courses/{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(int id)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == id);
        if (course is null)
            return NotFoundError("Course", id);
        if (!course.IsEditableBy(User))
            return Deny(course, "Course", id);
        if (await db.Topics.AnyAsync(t => t.CourseId == id))
            return ConflictError(
                "Course has topics and cannot be deleted. Delete the topics first."
            );

        db.Courses.Remove(course);
        await db.SaveChangesAsync();
        return NoContent();
    }
}
