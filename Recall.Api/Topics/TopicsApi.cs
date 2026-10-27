using System.Security.Claims;
using Microsoft.EntityFrameworkCore;

namespace Recall.Api;

public static class TopicsApi
{
    public static void MapTopicsApi(this RouteGroupBuilder api)
    {
        api.MapGet(
                "/courses/{courseId:int}/topics",
                async (
                    RecallDbContext db,
                    ClaimsPrincipal user,
                    int courseId,
                    int? page,
                    int? pageSize
                ) =>
                {
                    var course = await ApiHelpers
                        .ScopeCourses(db, user)
                        .FirstOrDefaultAsync(c => c.Id == courseId);
                    if (course is null)
                        return ApiHelpers.NotFound("Course", courseId);

                    var (p, size, offset) = ApiHelpers.ParsePaging(page, pageSize);
                    var query = db
                        .Topics.Include(t => t.Course)
                        .Where(t => t.CourseId == courseId)
                        .OrderBy(t => t.Position)
                        .ThenBy(t => t.Id);
                    var total = await query.CountAsync();
                    var items = await query.Skip(offset).Take(size).ToListAsync();

                    var links = new Dictionary<string, Link>
                    {
                        ["self"] = Links.Self(
                            $"/api/v1/courses/{courseId}/topics?page={p}&pageSize={size}"
                        ),
                        ["create"] = Links.Post($"/api/v1/courses/{courseId}/topics"),
                    };
                    if ((long)p * size < total)
                        links["next"] = Links.Self(
                            $"/api/v1/courses/{courseId}/topics?page={p + 1}&pageSize={size}"
                        );
                    if (p > 1)
                        links["prev"] = Links.Self(
                            $"/api/v1/courses/{courseId}/topics?page={p - 1}&pageSize={size}"
                        );

                    return Results.Ok(
                        new ListResponse<TopicDto>(
                            items.Select(Mappers.ToDto).ToList(),
                            links,
                            ApiHelpers.BuildMeta(p, size, total)
                        )
                    );
                }
            )
            .Produces<ListResponse<TopicDto>>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound);

        api.MapPost(
                "/courses/{courseId:int}/topics",
                async (
                    RecallDbContext db,
                    ClaimsPrincipal user,
                    int courseId,
                    TopicCreateRequest req
                ) =>
                {
                    var userId = user.UserId();
                    if (userId is null)
                        return ApiHelpers.Unauthorized();

                    var course = await db
                        .Courses.Include(c => c.Owner)
                        .FirstOrDefaultAsync(c => c.Id == courseId);
                    if (course is null)
                        return ApiHelpers.NotFound("Course", courseId);
                    if (course.OwnerId != userId && !user.IsAdmin())
                        return ApiHelpers.Deny(course, "Course", courseId);

                    var error =
                        Validation.CheckTitle(req.Title, 200, "Title")
                        ?? Validation.CheckOptionalText(req.Summary, 2000, "Summary");
                    if (error != null)
                        return ApiHelpers.ValidationError("Body", error);
                    if (req.Position is < 1)
                        return ApiHelpers.ValidationError("Body", "Position must be at least 1.");

                    var maxPosition =
                        await db
                            .Topics.Where(t => t.CourseId == courseId)
                            .MaxAsync(t => (int?)t.Position)
                        ?? 0;
                    // The next automatic position would overflow int: the caller must choose one explicitly.
                    if (req.Position is null && maxPosition == int.MaxValue)
                        return ApiHelpers.Conflict(
                            "No automatic topic position is left in this course; set 'position' explicitly."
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
                    await db.SaveChangesAsync();

                    return Results.Created($"/api/v1/topics/{topic.Id}", topic.ToDto());
                }
            )
            .Produces<TopicDto>(StatusCodes.Status201Created)
            .Produces<ErrorResponse>(StatusCodes.Status400BadRequest)
            .Produces<ErrorResponse>(StatusCodes.Status401Unauthorized)
            .Produces<ErrorResponse>(StatusCodes.Status403Forbidden)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound)
            .Produces<ErrorResponse>(StatusCodes.Status409Conflict);

        api.MapGet(
                "/topics/{id:int}",
                async (RecallDbContext db, ClaimsPrincipal user, int id) =>
                {
                    var topic = await db
                        .Topics.Include(t => t.Course)
                            .ThenInclude(c => c!.Owner)
                        .FirstOrDefaultAsync(t => t.Id == id);
                    if (topic is null)
                        return ApiHelpers.NotFound("Topic", id);

                    var courseVisible = topic.Course!.Visibility == CourseVisibility.Public;
                    var userId = user.UserId();
                    if (!courseVisible && userId != topic.Course.OwnerId && !user.IsAdmin())
                        return ApiHelpers.NotFound("Topic", id);

                    return Results.Ok(topic.ToDto());
                }
            )
            .Produces<TopicDto>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound);

        api.MapPatch(
                "/topics/{id:int}",
                async (RecallDbContext db, ClaimsPrincipal user, int id, TopicUpdateRequest req) =>
                {
                    var userId = user.UserId();
                    if (userId is null)
                        return ApiHelpers.Unauthorized();

                    var topic = await db
                        .Topics.Include(t => t.Course)
                            .ThenInclude(c => c!.Owner)
                        .FirstOrDefaultAsync(t => t.Id == id);
                    if (topic is null)
                        return ApiHelpers.NotFound("Topic", id);
                    if (topic.Course!.OwnerId != userId && !user.IsAdmin())
                        return ApiHelpers.Deny(topic.Course, "Topic", id);

                    var patchError =
                        Validation.CheckOptionalTitle(req.Title, 200, "Title")
                        ?? Validation.CheckOptionalText(req.Summary, 2000, "Summary")
                        ?? (req.Position is < 1 ? "Position must be at least 1." : null);
                    if (patchError != null)
                        return ApiHelpers.ValidationError("Body", patchError);

                    if (req.Title is not null)
                        topic.Title = req.Title.Trim();
                    if (req.Summary is not null)
                        topic.Summary = req.Summary.Trim();
                    if (req.Position is not null)
                        topic.Position = req.Position.Value;
                    topic.UpdatedAt = DateTime.UtcNow;

                    await db.SaveChangesAsync();
                    return Results.Ok(topic.ToDto());
                }
            )
            .Produces<TopicDto>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status400BadRequest)
            .Produces<ErrorResponse>(StatusCodes.Status401Unauthorized)
            .Produces<ErrorResponse>(StatusCodes.Status403Forbidden)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound);

        api.MapDelete(
                "/topics/{id:int}",
                async (RecallDbContext db, ClaimsPrincipal user, int id) =>
                {
                    var userId = user.UserId();
                    if (userId is null)
                        return ApiHelpers.Unauthorized();

                    var topic = await db
                        .Topics.Include(t => t.Course)
                            .ThenInclude(c => c!.Owner)
                        .Include(t => t.Cards)
                        .FirstOrDefaultAsync(t => t.Id == id);
                    if (topic is null)
                        return ApiHelpers.NotFound("Topic", id);
                    if (topic.Course!.OwnerId != userId && !user.IsAdmin())
                        return ApiHelpers.Deny(topic.Course, "Topic", id);
                    if (topic.Cards.Count > 0)
                        return ApiHelpers.Conflict(
                            "Topic has cards and cannot be deleted. Delete the cards first."
                        );

                    db.Topics.Remove(topic);
                    await db.SaveChangesAsync();
                    return Results.NoContent();
                }
            )
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorResponse>(StatusCodes.Status401Unauthorized)
            .Produces<ErrorResponse>(StatusCodes.Status403Forbidden)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound)
            .Produces<ErrorResponse>(StatusCodes.Status409Conflict);
    }
}

public record TopicCreateRequest(string Title, string? Summary, int? Position);

public record TopicUpdateRequest(string? Title, string? Summary, int? Position);

public record TopicDto(
    int Id,
    int CourseId,
    string CourseTitle,
    string Title,
    int Position,
    string Summary,
    DateTime CreatedAt,
    DateTime UpdatedAt
);

public static partial class Mappers
{
    public static TopicDto ToDto(this Topic t) =>
        new(
            t.Id,
            t.CourseId,
            t.Course.Title,
            t.Title,
            t.Position,
            t.Summary,
            t.CreatedAt,
            t.UpdatedAt
        );
}
