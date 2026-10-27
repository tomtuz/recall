using System.Security.Claims;
using Microsoft.EntityFrameworkCore;

namespace Recall.Api;

public static class CoursesApi
{
    public static void MapCoursesApi(this RouteGroupBuilder api)
    {
        api.MapGet(
                "/courses",
                async (
                    RecallDbContext db,
                    int? page,
                    int? pageSize,
                    string? search,
                    string? visibility,
                    string? sort,
                    ClaimsPrincipal user
                ) =>
                {
                    // Unknown filter or sort values are client errors, not a silent fallback.
                    visibility = visibility?.ToLowerInvariant();
                    if (visibility is not null and not ("public" or "private"))
                        return ApiHelpers.ValidationError(
                            "visibility",
                            "Visibility filter must be 'public' or 'private'."
                        );
                    if (sort is not null && !Validation.CourseSorts.Contains(sort))
                        return ApiHelpers.ValidationError(
                            "sort",
                            $"Sort must be one of: {string.Join(", ", Validation.CourseSorts)}."
                        );

                    var (p, size, offset) = ApiHelpers.ParsePaging(page, pageSize);
                    var query = ApiHelpers.ScopeCourses(db, user);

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

                    query = sort switch
                    {
                        "title" => query.OrderBy(c => c.Title).ThenBy(c => c.Id),
                        "-title" => query.OrderByDescending(c => c.Title).ThenBy(c => c.Id),
                        "code" => query.OrderBy(c => c.Code).ThenBy(c => c.Id),
                        _ => query.OrderByDescending(c => c.CreatedAt).ThenBy(c => c.Id),
                    };

                    var total = await query.CountAsync();
                    var items = await query.Skip(offset).Take(size).ToListAsync();
                    var dtoItems = items.Select(Mappers.ToDto).ToList();

                    var queryParams = $"pageSize={size}";
                    if (!string.IsNullOrWhiteSpace(search))
                        queryParams += $"&search={Uri.EscapeDataString(search)}";
                    if (visibility is not null)
                        queryParams += $"&visibility={visibility}";
                    queryParams += sort is null ? "" : $"&sort={sort}";

                    var links = new Dictionary<string, Link>
                    {
                        ["self"] = Links.Self($"/api/v1/courses?page={p}&{queryParams}"),
                        ["first"] = Links.Self($"/api/v1/courses?page=1&{queryParams}"),
                        ["create"] = Links.Post("/api/v1/courses"),
                    };
                    if ((long)p * size < total)
                        links["next"] = Links.Self($"/api/v1/courses?page={p + 1}&{queryParams}");
                    if (p > 1)
                        links["prev"] = Links.Self($"/api/v1/courses?page={p - 1}&{queryParams}");

                    return Results.Ok(
                        new ListResponse<CourseDto>(
                            dtoItems,
                            links,
                            ApiHelpers.BuildMeta(p, size, total)
                        )
                    );
                }
            )
            .Produces<ListResponse<CourseDto>>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status400BadRequest);

        api.MapPost(
                "/courses",
                async (
                    RecallDbContext db,
                    PasswordHasher hasher,
                    ClaimsPrincipal user,
                    CourseCreateRequest req
                ) =>
                {
                    if (user.UserId() is null)
                        return ApiHelpers.Unauthorized();

                    var error =
                        Validation.CheckTitle(req.Title, 200, "Title")
                        ?? Validation.CheckTitle(req.Code, 30, "Code")
                        ?? Validation.CheckOptionalText(req.Description, 2000, "Description");
                    if (error != null)
                        return ApiHelpers.ValidationError("Body", error);
                    if (req.Visibility is not null)
                    {
                        var visibilityError = Validation.CheckVisibility(req.Visibility);
                        if (visibilityError != null)
                            return ApiHelpers.ValidationError("Body", visibilityError);
                    }

                    var course = new Course
                    {
                        Code = req.Code.Trim(),
                        Title = req.Title.Trim(),
                        Description = req.Description?.Trim() ?? "",
                        Visibility =
                            req.Visibility == "Public"
                                ? CourseVisibility.Public
                                : CourseVisibility.Private,
                        OwnerId = user.UserId()!.Value,
                        Owner = null!,
                        CreatedAt = DateTime.UtcNow,
                        UpdatedAt = DateTime.UtcNow,
                    };
                    db.Courses.Add(course);
                    await db.Entry(course).Reference(c => c.Owner).LoadAsync();
                    await db.SaveChangesAsync();

                    return Results.Created($"/api/v1/courses/{course.Id}", course.ToDto());
                }
            )
            .Produces<CourseDto>(StatusCodes.Status201Created)
            .Produces<ErrorResponse>(StatusCodes.Status400BadRequest)
            .Produces<ErrorResponse>(StatusCodes.Status401Unauthorized)
            .Produces<ErrorResponse>(StatusCodes.Status409Conflict);

        api.MapGet(
                "/courses/{id:int}",
                async (RecallDbContext db, ClaimsPrincipal user, int id) =>
                {
                    var course = await ApiHelpers
                        .ScopeCourses(db, user)
                        .FirstOrDefaultAsync(c => c.Id == id);
                    return course is null
                        ? ApiHelpers.NotFound("Course", id)
                        : Results.Ok(course.ToDto());
                }
            )
            .Produces<CourseDto>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound);

        api.MapPatch(
                "/courses/{id:int}",
                async (RecallDbContext db, ClaimsPrincipal user, int id, CourseUpdateRequest req) =>
                {
                    var userId = user.UserId();
                    if (userId is null)
                        return ApiHelpers.Unauthorized();

                    var course = await db
                        .Courses.Include(c => c.Owner)
                        .FirstOrDefaultAsync(c => c.Id == id);
                    if (course is null)
                        return ApiHelpers.NotFound("Course", id);
                    if (course.OwnerId != userId && !user.IsAdmin())
                        return ApiHelpers.Deny(course, "Course", id);

                    var patchError =
                        Validation.CheckOptionalTitle(req.Title, 200, "Title")
                        ?? Validation.CheckOptionalTitle(req.Code, 30, "Code")
                        ?? Validation.CheckOptionalText(req.Description, 2000, "Description")
                        ?? Validation.CheckVisibility(req.Visibility);
                    if (patchError != null)
                        return ApiHelpers.ValidationError("Body", patchError);

                    if (req.Title is not null)
                        course.Title = req.Title.Trim();
                    if (req.Description is not null)
                        course.Description = req.Description.Trim();
                    if (req.Code is not null)
                        course.Code = req.Code.Trim();
                    if (req.Visibility is not null)
                        course.Visibility =
                            req.Visibility == "Public"
                                ? CourseVisibility.Public
                                : CourseVisibility.Private;
                    course.UpdatedAt = DateTime.UtcNow;

                    await db.SaveChangesAsync();
                    return Results.Ok(course.ToDto());
                }
            )
            .Produces<CourseDto>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status400BadRequest)
            .Produces<ErrorResponse>(StatusCodes.Status401Unauthorized)
            .Produces<ErrorResponse>(StatusCodes.Status403Forbidden)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound)
            .Produces<ErrorResponse>(StatusCodes.Status409Conflict);

        api.MapDelete(
                "/courses/{id:int}",
                async (RecallDbContext db, ClaimsPrincipal user, int id) =>
                {
                    var userId = user.UserId();
                    if (userId is null)
                        return ApiHelpers.Unauthorized();

                    var course = await db
                        .Courses.AsNoTracking()
                        .Include(c => c.Topics)
                        .FirstOrDefaultAsync(c => c.Id == id);
                    if (course is null)
                        return ApiHelpers.NotFound("Course", id);
                    if (course.OwnerId != userId && !user.IsAdmin())
                        return ApiHelpers.Deny(course, "Course", id);
                    if (course.Topics.Count > 0)
                        return ApiHelpers.Conflict(
                            "Course has topics and cannot be deleted. Delete the topics first."
                        );

                    db.Courses.Remove(course);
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

public record CourseCreateRequest(
    string Code,
    string Title,
    string? Description,
    string? Visibility
);

public record CourseUpdateRequest(
    string? Code,
    string? Title,
    string? Description,
    string? Visibility
);

/// <summary>Flat DTO shape returned by the API — decoupled from EF entities.</summary>
public record CourseDto(
    int Id,
    string Code,
    string Title,
    string Description,
    string Visibility,
    int OwnerId,
    string OwnerName,
    DateTime CreatedAt,
    DateTime UpdatedAt
);

public static partial class Mappers
{
    public static CourseDto ToDto(this Course c) =>
        new(
            c.Id,
            c.Code,
            c.Title,
            c.Description,
            c.Visibility.ToString(),
            c.OwnerId,
            c.Owner?.DisplayName ?? "",
            c.CreatedAt,
            c.UpdatedAt
        );
}
