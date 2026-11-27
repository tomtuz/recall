using System.Security.Claims;
using Recall.Api.Common;

namespace Recall.Api.Courses;

/// <summary>Who may read or change a course; topics and cards inherit their course's rules.</summary>
public static class CourseAccess
{
    /// <summary>Guests see public courses only; owners and admins see their own private ones too.</summary>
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
        course.Visibility == CourseVisibility.Public
        || course.OwnerId == user.UserId()
        || user.IsAdmin();

    public static bool IsEditableBy(this Course course, ClaimsPrincipal user) =>
        course.OwnerId == user.UserId() || user.IsAdmin();
}
