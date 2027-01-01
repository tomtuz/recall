using Microsoft.AspNetCore.Mvc;

namespace Recall.Api.Common;

/// <summary>The error answers that controllers, services and middleware share.</summary>
public static class ApiErrors
{
    public static ObjectResult Create(int statusCode, string code, string message) =>
        new(new ErrorResponse([new ErrorDetail(code, message)])) { StatusCode = statusCode };

    /// <summary>The same answer from middleware, before or after the controllers.</summary>
    public static Task WriteAsync(HttpContext http, int statusCode, string code, string message)
    {
        http.Response.StatusCode = statusCode;
        return http.Response.WriteAsJsonAsync(new ErrorResponse([new ErrorDetail(code, message)]));
    }

    public static ObjectResult Validation(string field, string message) =>
        Create(StatusCodes.Status400BadRequest, "VALIDATION_ERROR", $"{field}: {message}");

    public static ObjectResult NotFound(string resource, object id) =>
        Create(StatusCodes.Status404NotFound, "NOT_FOUND", $"{resource} '{id}' was not found.");

    public static ObjectResult Conflict(string message) =>
        Create(StatusCodes.Status409Conflict, "CONFLICT", message);

    public static ObjectResult Forbidden() =>
        Create(StatusCodes.Status403Forbidden, "FORBIDDEN", "You do not own this resource.");

    public static ObjectResult AdministratorsOnly() =>
        Create(
            StatusCodes.Status403Forbidden,
            "FORBIDDEN",
            "Only an administrator can change this."
        );

    public static ObjectResult Unauthorized() =>
        Create(StatusCodes.Status401Unauthorized, "UNAUTHORIZED", "Authentication is required.");
}
