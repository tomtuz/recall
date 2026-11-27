using Microsoft.AspNetCore.Mvc;
using Recall.Api.Courses;

namespace Recall.Api.Common;

/// <summary>
/// Base class of every API controller: routes under /api/v1, JSON responses, and the
/// error envelope every 4xx uses: <c>{ "errors": [{ "code", "message" }] }</c>.
/// </summary>
[ApiController]
[Route("api/v1")]
[Produces("application/json")]
public abstract class ApiControllerBase : ControllerBase
{
    /// <summary>The signed-in user's id, or null for a guest.</summary>
    protected int? CurrentUserId => User.UserId();

    protected bool IsAdmin => User.IsAdmin();

    protected static ObjectResult Error(int statusCode, string code, string message) =>
        new(new ErrorResponse([new ErrorDetail(code, message)])) { StatusCode = statusCode };

    protected static ObjectResult ValidationError(string field, string message) =>
        Error(StatusCodes.Status400BadRequest, "VALIDATION_ERROR", $"{field}: {message}");

    protected static ObjectResult NotFoundError(string resource, object id) =>
        Error(StatusCodes.Status404NotFound, "NOT_FOUND", $"{resource} '{id}' was not found.");

    protected static ObjectResult ConflictError(string message) =>
        Error(StatusCodes.Status409Conflict, "CONFLICT", message);

    protected static ObjectResult UnauthorizedError() =>
        Error(StatusCodes.Status401Unauthorized, "UNAUTHORIZED", "Authentication is required.");

    /// <summary>
    /// Refusal for a caller who does not own the course: 403 when the course is public
    /// (visible anyway), 404 when it is private, so writes never reveal that it exists.
    /// </summary>
    protected static ObjectResult Deny(Course course, string resource, object id) =>
        course.Visibility == CourseVisibility.Public
            ? Error(StatusCodes.Status403Forbidden, "FORBIDDEN", "You do not own this resource.")
            : NotFoundError(resource, id);
}
