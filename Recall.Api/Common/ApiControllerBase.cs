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
        ApiErrors.Create(statusCode, code, message);

    protected static ObjectResult ValidationError(string field, string message) =>
        ApiErrors.Validation(field, message);

    protected static ObjectResult NotFoundError(string resource, object id) =>
        ApiErrors.NotFound(resource, id);

    protected static ObjectResult ConflictError(string message) => ApiErrors.Conflict(message);

    protected static ObjectResult UnauthorizedError() => ApiErrors.Unauthorized();

    /// <summary>403 for a public course, 404 for a private one (CourseAccess.Deny).</summary>
    protected static ObjectResult Deny(Course course, string resource, object id) =>
        CourseAccess.Deny(course, resource, id);
}
