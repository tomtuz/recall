using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Common;
using Recall.Api.Courses;

namespace Recall.Api.Topics;

/// <summary>Topics of a course.</summary>
public class TopicsController(RecallDbContext db) : ApiControllerBase
{
    [HttpGet("courses/{courseId:int}/topics")]
    [ProducesResponseType<ListResponse<TopicDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> List(
        int courseId,
        int? page,
        int? pageSize,
        CancellationToken ct
    )
    {
        var course = await db
            .Courses.VisibleTo(User)
            .FirstOrDefaultAsync(c => c.Id == courseId, ct);
        if (course is null)
            return NotFoundError("Course", courseId);

        if (PageRequest.Validate(page, pageSize) is { } badPage)
            return ValidationError(badPage.Field, badPage.Message);
        var paging = PageRequest.From(page, pageSize);
        var query = db
            .Topics.Include(t => t.Course)
            .Where(t => t.CourseId == courseId)
            .OrderBy(t => t.Position)
            .ThenBy(t => t.Id);
        var total = await query.CountAsync(ct);
        var items = await query.Skip(paging.Offset).Take(paging.Size).ToListAsync(ct);

        return Ok(
            paging.ToResponse(
                [.. items.Select(t => t.ToDto())],
                total,
                $"/api/v1/courses/{courseId}/topics",
                createHref: $"/api/v1/courses/{courseId}/topics"
            )
        );
    }

    [HttpPost("courses/{courseId:int}/topics")]
    [ProducesResponseType<TopicDto>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Create(
        int courseId,
        TopicCreateRequest req,
        CancellationToken ct
    )
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == courseId, ct);
        if (course is null)
            return NotFoundError("Course", courseId);
        if (!course.IsEditableBy(User))
            return Deny(course, "Course", courseId);

        var error =
            Validation.CheckTitle(req.Title, 200, "Title")
            ?? Validation.CheckOptionalText(req.Summary, 2000, "Summary");
        if (error != null)
            return ValidationError("Body", error);
        if (req.Position is < 1)
            return ValidationError("Body", "Position must be at least 1.");

        var maxPosition =
            await db.Topics.Where(t => t.CourseId == courseId).MaxAsync(t => (int?)t.Position, ct)
            ?? 0;
        // Automatic position = last + 1; at int.MaxValue there is no next position.
        if (req.Position is null && maxPosition == int.MaxValue)
            return ConflictError(
                "No automatic position is left after the last topic. Send an explicit position."
            );

        var topic = new Topic
        {
            CourseId = courseId,
            Title = req.Title.Trim(),
            Summary = req.Summary?.Trim() ?? "",
            Position = req.Position ?? maxPosition + 1,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow,
            Course = course,
        };
        db.Topics.Add(topic);
        db.MarkAdminChange(User, course);
        await db.SaveChangesAsync(ct);

        return Created($"/api/v1/topics/{topic.Id}", topic.ToDto());
    }

    [HttpGet("topics/{id:int}")]
    [ProducesResponseType<TopicDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Get(int id, CancellationToken ct)
    {
        var topic = await FindTopicAsync(id, ct);
        if (topic is null || !topic.Course.IsVisibleTo(User))
            return NotFoundError("Topic", id);

        return Ok(topic.ToDto());
    }

    /// <summary>One topic addressed through its course: GET /courses/1/topics/18.</summary>
    [HttpGet("courses/{courseId:int}/topics/{id:int}")]
    [ProducesResponseType<TopicDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetInCourse(int courseId, int id, CancellationToken ct)
    {
        if (!await db.Courses.VisibleTo(User).AnyAsync(c => c.Id == courseId, ct))
            return NotFoundError("Course", courseId);
        var topic = await FindTopicAsync(id, ct);
        if (topic is null || topic.CourseId != courseId)
            return NotFoundError("Topic", id);
        return Ok(topic.ToDto());
    }

    [HttpPatch("topics/{id:int}")]
    [ProducesResponseType<TopicDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Update(int id, TopicUpdateRequest req, CancellationToken ct)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var topic = await FindTopicAsync(id, ct);
        if (topic is null)
            return NotFoundError("Topic", id);
        if (!topic.Course.IsEditableBy(User))
            return Deny(topic.Course, "Topic", id);

        var patchError =
            Validation.CheckOptionalTitle(req.Title, 200, "Title")
            ?? Validation.CheckOptionalText(req.Summary, 2000, "Summary")
            ?? (req.Position is < 1 ? "Position must be at least 1." : null);
        if (patchError != null)
            return ValidationError("Body", patchError);

        if (req.Title is not null)
            topic.Title = req.Title.Trim();
        if (req.Summary is not null)
            topic.Summary = req.Summary.Trim();
        if (req.Position is not null)
            topic.Position = req.Position.Value;
        db.ChangeTracker.DetectChanges();
        if (db.Entry(topic).State == EntityState.Modified)
            topic.UpdatedAt = DateTime.UtcNow;

        db.MarkAdminChange(User, topic.Course);
        await db.SaveChangesAsync(ct);
        return Ok(topic.ToDto());
    }

    [HttpDelete("topics/{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var topic = await db
            .Topics.Include(t => t.Course)
            .Include(t => t.Cards)
            .FirstOrDefaultAsync(t => t.Id == id, ct);
        if (topic is null)
            return NotFoundError("Topic", id);
        if (!topic.Course.IsEditableBy(User))
            return Deny(topic.Course, "Topic", id);
        if (topic.Cards.Count > 0)
            return ConflictError("Topic has cards and cannot be deleted. Delete the cards first.");

        db.Topics.Remove(topic);
        db.MarkAdminChange(User, topic.Course);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private Task<Topic?> FindTopicAsync(int id, CancellationToken ct) =>
        db.Topics.Include(t => t.Course).FirstOrDefaultAsync(t => t.Id == id, ct);
}
