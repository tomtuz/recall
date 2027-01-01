using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Common;

namespace Recall.Api.Courses;

/// <summary>Who may read or change a course; topics and cards follow the rules of their
/// course.</summary>
public static class CourseAccess
{
    /// <summary>Refusal for a caller who does not own the course: 403 when the course is public
    /// (visible anyway), 404 when it is private, so writes never reveal that it exists.</summary>
    public static ObjectResult Deny(Course course, string resource, object id) =>
        course.Visibility == CourseVisibility.Public
            ? ApiErrors.Forbidden()
            : ApiErrors.NotFound(resource, id);

    /// <summary>Guests see public courses only; owners and admins see their own private ones
    /// too.</summary>
    public static IQueryable<Course> VisibleTo(
        this IQueryable<Course> courses,
        ClaimsPrincipal user
    )
    {
        var userId = user.UserId();
        if (user.IsAdmin())
            return courses;
        if (userId is null)
            return courses.Where(c => c.Visibility == CourseVisibility.Public);
        return courses.Where(c => c.Visibility == CourseVisibility.Public || c.OwnerId == userId);
    }

    public static bool IsVisibleTo(this Course course, ClaimsPrincipal user) =>
        course.Visibility == CourseVisibility.Public || course.IsEditableBy(user);

    public static bool IsEditableBy(this Course course, ClaimsPrincipal user) =>
        user.OwnsCourse(course) || user.IsAdmin();

    /// <summary>Review progress belongs to the course owner; administrators moderate content,
    /// not progress.</summary>
    public static bool OwnsCourse(this ClaimsPrincipal user, Course course) =>
        user.UserId() is { } id && id == course.OwnerId;

    /// <summary>Call right before the save: dates the course when an administrator changes somebody else's.
    /// A save that changes nothing (UpdatedAt alone) leaves the date as it is.</summary>
    public static void MarkAdminChange(this RecallDbContext db, ClaimsPrincipal user, Course course)
    {
        if (!user.IsAdmin() || user.OwnsCourse(course))
            return;
        var changed = db
            .ChangeTracker.Entries()
            .Any(e =>
                e.State is EntityState.Added or EntityState.Deleted
                || (
                    e.State == EntityState.Modified
                    && e.Properties.Any(p =>
                        p.IsModified && p.Metadata.Name != nameof(Course.UpdatedAt)
                    )
                )
            );
        if (changed)
            course.AdminChangedAt = DateTime.UtcNow;
    }
}
