using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Common;
using Recall.Api.Courses;
using Recall.Api.Data;

namespace Recall.Api.Topics;

public class TopicsController(RecallDbContext db) : ApiControllerBase
{
    [HttpGet("courses/{courseId:int}/topics")]
    [ProducesResponseType<ListResponse<TopicDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> List(int courseId, int? page, int? pageSize)
    {
        if (!await db.Courses.VisibleTo(User).AnyAsync(c => c.Id == courseId))
            return NotFoundError("Course", courseId);

        if (PageRequest.Validate(page, pageSize) is { } badPage)
            return ValidationError(badPage.Field, badPage.Message);

        var paging = PageRequest.From(page, pageSize);
        var query = db
            .Topics.Include(t => t.Course)
            .Where(t => t.CourseId == courseId)
            .OrderBy(t => t.Position)
            .ThenBy(t => t.Id);
        var total = await query.CountAsync();
        var items = await query.Skip(paging.Offset).Take(paging.Size).ToListAsync();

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
    public async Task<IActionResult> Create(int courseId, TopicCreateRequest req)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == courseId);
        if (course is null)
            return NotFoundError("Course", courseId);
        if (!course.IsEditableBy(User))
            return Deny(course, "Course", courseId);

        var error =
            Validation.CheckTitle(req.Title, 200, "Title")
            ?? Validation.CheckOptionalText(req.Summary, 2000, "Summary")
            ?? CheckPosition(req.Position);
        if (error != null)
            return ValidationError("Body", error);

        var maxPosition =
            await db.Topics.Where(t => t.CourseId == courseId).MaxAsync(t => (int?)t.Position) ?? 0;
        // The next automatic position would overflow int: the caller must choose one explicitly.
        if (req.Position is null && maxPosition == int.MaxValue)
            return ConflictError(
                "No automatic topic position is left in this course; set 'position' explicitly."
            );

        var now = DateTime.UtcNow;
        var topic = new Topic
        {
            CourseId = courseId,
            Course = course,
            Title = req.Title.Trim(),
            Summary = req.Summary?.Trim() ?? "",
            Position = req.Position ?? maxPosition + 1,
            CreatedAt = now,
            UpdatedAt = now,
        };
        db.Topics.Add(topic);
        await db.SaveChangesAsync();

        return Created($"/api/v1/topics/{topic.Id}", topic.ToDto());
    }

    [HttpGet("topics/{id:int}")]
    [ProducesResponseType<TopicDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Get(int id)
    {
        var topic = await FindTopicAsync(id);
        if (topic is null || !topic.Course.IsVisibleTo(User))
            return NotFoundError("Topic", id);
        return Ok(topic.ToDto());
    }

    /// <summary>One topic addressed through its course: GET /courses/1/topics/18.</summary>
    [HttpGet("courses/{courseId:int}/topics/{id:int}")]
    [ProducesResponseType<TopicDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetInCourse(int courseId, int id)
    {
        if (!await db.Courses.VisibleTo(User).AnyAsync(c => c.Id == courseId))
            return NotFoundError("Course", courseId);
        var topic = await FindTopicAsync(id);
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
    public async Task<IActionResult> Update(int id, TopicUpdateRequest req)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var topic = await FindTopicAsync(id);
        if (topic is null)
            return NotFoundError("Topic", id);
        if (!topic.Course.IsEditableBy(User))
            return Deny(topic.Course, "Topic", id);

        var error =
            Validation.CheckOptionalTitle(req.Title, 200, "Title")
            ?? Validation.CheckOptionalText(req.Summary, 2000, "Summary")
            ?? CheckPosition(req.Position);
        if (error != null)
            return ValidationError("Body", error);

        if (req.Title is not null)
            topic.Title = req.Title.Trim();
        if (req.Summary is not null)
            topic.Summary = req.Summary.Trim();
        if (req.Position is not null)
            topic.Position = req.Position.Value;
        topic.UpdatedAt = DateTime.UtcNow;

        await db.SaveChangesAsync();
        return Ok(topic.ToDto());
    }

    [HttpDelete("topics/{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(int id)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var topic = await FindTopicAsync(id);
        if (topic is null)
            return NotFoundError("Topic", id);
        if (!topic.Course.IsEditableBy(User))
            return Deny(topic.Course, "Topic", id);
        if (await db.Cards.AnyAsync(c => c.TopicId == id))
            return ConflictError("Topic has cards and cannot be deleted. Delete the cards first.");

        db.Topics.Remove(topic);
        await db.SaveChangesAsync();
        return NoContent();
    }

    private Task<Topic?> FindTopicAsync(int id) =>
        db.Topics.Include(t => t.Course).FirstOrDefaultAsync(t => t.Id == id);

    private static string? CheckPosition(int? position) =>
        position is < 1 ? "Position must be at least 1." : null;
}
