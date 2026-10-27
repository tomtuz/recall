using System.Security.Claims;
using Microsoft.EntityFrameworkCore;

namespace Recall.Api;

/// <summary>Shared helpers: paging, validation errors, access control.</summary>
public static partial class ApiHelpers
{
    public const int MaxPageSize = 100;

    public static (int Page, int PageSize, int Offset) ParsePaging(int? page, int? pageSize)
    {
        var p = Math.Max(1, page ?? 1);
        var size = Math.Clamp(pageSize ?? 10, 1, MaxPageSize);
        // Guard against int overflow in the offset calculation (page near int.MaxValue).
        var maxPage = int.MaxValue / size;
        if (p > maxPage)
            p = maxPage;
        return (p, size, (p - 1) * size);
    }

    public static PagedMeta BuildMeta(int page, int pageSize, int totalItems) =>
        new(page, pageSize, totalItems, (int)Math.Ceiling(totalItems / (double)pageSize));

    public static IResult ValidationError(string field, string message) =>
        Results.Json(
            new ErrorResponse([new ErrorDetail("VALIDATION_ERROR", $"{field}: {message}")]),
            statusCode: StatusCodes.Status400BadRequest
        );

    public static IResult NotFound(string resource, object id) =>
        Results.Json(
            new ErrorResponse([new ErrorDetail("NOT_FOUND", $"{resource} '{id}' was not found.")]),
            statusCode: StatusCodes.Status404NotFound
        );

    public static IResult Conflict(string message) =>
        Results.Json(
            new ErrorResponse([new ErrorDetail("CONFLICT", message)]),
            statusCode: StatusCodes.Status409Conflict
        );

    public static IResult Forbidden() =>
        Results.Json(
            new ErrorResponse([new ErrorDetail("FORBIDDEN", "You do not own this resource.")]),
            statusCode: StatusCodes.Status403Forbidden
        );

    public static IResult Unauthorized() =>
        Results.Json(
            new ErrorResponse([new ErrorDetail("UNAUTHORIZED", "Authentication is required.")]),
            statusCode: StatusCodes.Status401Unauthorized
        );

    /// <summary>Guests see public courses only; owners and admins see their own private ones too.</summary>
    public static IQueryable<Course> ScopeCourses(RecallDbContext db, ClaimsPrincipal user)
    {
        var userId = user.UserId();
        var isAdmin = user.IsAdmin();
        var query = db.Courses.Include(c => c.Owner).AsQueryable();
        if (isAdmin)
            return query;
        if (userId is null)
            return query.Where(c => c.Visibility == CourseVisibility.Public);
        return query.Where(c => c.Visibility == CourseVisibility.Public || c.OwnerId == userId);
    }

    public static int? UserId(this ClaimsPrincipal user) =>
        int.TryParse(user.FindFirstValue("sub"), out var id) ? id : null;

    public static bool IsAdmin(this ClaimsPrincipal user) =>
        user.UserId() is not null && user.FindFirstValue("role") == "Administrator";

    /// <summary>Refusal for a caller who does not own the course: 403 when the course is public
    /// (visible anyway), 404 when it is private, so writes never reveal that it exists.</summary>
    public static IResult Deny(Course course, string resource, object id) =>
        course.Visibility == CourseVisibility.Public ? Forbidden() : NotFound(resource, id);
}
