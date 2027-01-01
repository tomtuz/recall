using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc.ApiExplorer;
using Microsoft.OpenApi.Models;
using Recall.Api.Common;
using Swashbuckle.AspNetCore.SwaggerGen;

namespace Recall.Api.Swagger;

/// <summary>
/// Group, summary and response examples for every operation, in one table: an endpoint
/// that is missing here fails the export, so the contract cannot fall behind the code.
/// The table also gives the order of the operations in the contract.
/// </summary>
public sealed class SwaggerDocsOperationFilter : IOperationFilter
{
    private static readonly Dictionary<string, (string Tag, string Summary)> Operations = new()
    {
        ["POST admin/access"] = (
            "Account access",
            "Administrator only. Search names or emails with paging and 30 days of password link history."
        ),
        ["POST admin/access/{id}/password-link"] = (
            "Account access",
            "Issue a single-use password link to a non-administrator. Requires recent administrator sign-in. Shown once, valid 20 minutes."
        ),
        ["POST auth/password-link/check"] = (
            "Account access",
            "Check a password link without consuming it."
        ),
        ["POST auth/password-link"] = (
            "Account access",
            "Set an 8–128 character password, consume the link and end every session. Include the current authenticator code if enabled."
        ),
        ["GET media/{file}"] = (
            "Library",
            "Read an accessible picture or revalidate its ETag with If-None-Match. Use uploaded=true for the caller's own uploads only."
        ),
        ["GET courses"] = ("Courses", "List courses with search, filters, sorting and paging"),
        ["POST courses"] = ("Courses", "Create a course"),
        ["GET courses/{id}"] = ("Courses", "Read a course"),
        ["PATCH courses/{id}"] = ("Courses", "Change some fields of a course"),
        ["DELETE courses/{id}"] = ("Courses", "Delete an empty course"),
        ["POST courses/{id}/copy"] = ("Courses", "Copy a public course with its topics and cards"),
        ["GET courses/{courseId}/topics"] = ("Topics", "List the topics of a course"),
        ["POST courses/{courseId}/topics"] = ("Topics", "Create a topic in a course"),
        ["GET topics/{id}"] = ("Topics", "Read a topic"),
        ["GET courses/{courseId}/topics/{id}"] = ("Topics", "Read a topic through its course"),
        ["PATCH topics/{id}"] = ("Topics", "Change some fields of a topic"),
        ["DELETE topics/{id}"] = ("Topics", "Delete an empty topic"),
        ["GET topics/{topicId}/cards"] = ("Cards", "List the cards of a topic"),
        ["POST topics/{topicId}/cards"] = ("Cards", "Create a card in a topic"),
        ["GET cards/{id}"] = ("Cards", "Read a card"),
        ["PATCH cards/{id}"] = ("Cards", "Edit a card or move it within the course"),
        ["DELETE cards/{id}"] = ("Cards", "Delete a card"),
        ["GET courses/{courseId}/topics/{topicId}/cards"] = (
            "Cards",
            "List cards through the full course / topic path"
        ),
        ["GET courses/{courseId}/topics/{topicId}/cards/{id}"] = (
            "Cards",
            "Read a card through the full course / topic path"
        ),
        ["POST topics/{id}/cards/import"] = ("Cards", "Create many cards at once (all or nothing)"),
        ["GET courses/{id}/overview"] = ("Courses", "Course totals and per-topic counts"),
        ["GET me/dashboard"] = ("Study", "Study summary over the caller's courses"),
        ["GET review/queue"] = ("Study", "Cards that are due for review"),
        ["POST cards/{id}/review"] = ("Study", "Rate a card and schedule its next review"),
        ["GET me"] = ("Profile", "Read the caller's profile"),
        ["PATCH me"] = ("Profile", "Change the caller's display name or icon"),
        ["PUT me/diagnostics"] = (
            "Profile",
            "Let a fault report carry device details, or stop it at once"
        ),
        ["GET library"] = (
            "Library",
            "Everything the caller may read in one snapshot (used by the web client)"
        ),
        ["POST media"] = (
            "Library",
            "Clean a still WebP picture (4 MiB, 4096 per side, 4194304 pixels, RGB profile up to 64 KiB)"
        ),
        ["POST auth/register"] = ("Auth", "Create an account and sign in"),
        ["POST auth/login"] = (
            "Auth",
            "Sign in with email and password (and a TOTP code when enabled)"
        ),
        ["POST auth/refresh"] = (
            "Auth",
            "Exchange a refresh token for a new token pair (rotation)"
        ),
        ["POST auth/logout"] = ("Auth", "End the session and revoke its refresh tokens"),
        ["GET auth/sessions"] = ("Auth", "List the caller's sessions"),
        ["DELETE auth/sessions/{id}"] = ("Auth", "Revoke one of the caller's sessions"),
        ["GET auth/totp"] = ("Auth", "Two-factor status"),
        ["POST auth/totp/setup"] = ("Auth", "Start two-factor setup: secret and QR code"),
        ["POST auth/totp/enable"] = ("Auth", "Turn two-factor sign-in on with a current code"),
        ["POST auth/totp/disable"] = ("Auth", "Turn two-factor sign-in off with a current code"),
    };

    private static readonly Dictionary<int, (string Code, string Message)> Errors = new()
    {
        [400] = ("VALIDATION_ERROR", "Body: Title is required."),
        [401] = ("UNAUTHORIZED", "Authentication is required."),
        [403] = ("FORBIDDEN", "You do not own this resource."),
        [404] = ("NOT_FOUND", "Course '42' was not found."),
        [409] = ("CONFLICT", "The resource changed or was deleted. Reload and try again."),
        [413] = ("PAYLOAD_TOO_LARGE", "The request body is too large."),
        [415] = ("UNSUPPORTED_MEDIA_TYPE", "Content-Type must be application/json."),
        [429] = ("RATE_LIMITED", "Too many requests. Try again later."),
    };

    private static readonly List<string> Order = [.. Operations.Keys];

    /// <summary>Sort key: a number, so the order does not depend on how endpoints are split
    /// into classes.</summary>
    public static string OrderOf(ApiDescription api) => $"{Order.IndexOf(KeyOf(api)):D3}";

    // "courses/{id:int}" and "courses/{id}" are the same documented path.
    private static string KeyOf(ApiDescription api) =>
        api.HttpMethod
        + " "
        + Regex.Replace(api.RelativePath!["api/v1/".Length..], @":\w+(\([^)]*\))?(?=\})", "");

    public void Apply(OpenApiOperation operation, OperationFilterContext context)
    {
        var key = KeyOf(context.ApiDescription);
        if (!Operations.TryGetValue(key, out var doc))
            throw new InvalidOperationException(
                $"{key} has no entry in {nameof(SwaggerDocsOperationFilter)}."
            );
        operation.Tags = [new OpenApiTag { Name = doc.Tag }];
        operation.Summary = doc.Summary;
        if (key == "PATCH cards/{id}")
            operation.Description =
                "To move a card, send its current fromTopicId and destination topicId together. "
                + "Only the owner or an administrator can edit it. A missing destination or one outside the course returns 404. "
                + "A stale source returns 409. Edits and the move apply together, preserving the card ID, progress and creation order.";
        if (
            key
            is "POST media"
                or "POST courses/{id}/copy"
                or "POST topics/{topicId}/cards"
                or "PATCH cards/{id}"
                or "POST topics/{id}/cards/import"
        )
            operation.Description = (
                (operation.Description ?? "")
                + " "
                + "409 PICTURE_QUOTA: "
                + Recall.Api.Pictures.PictureQuota.Message
                + " Each distinct picture counts once per account by stored size, including copies and "
                + "imports. Unattached uploads reserve space for 24 hours. Removing the last card "
                + "reference frees space immediately. Limits are configurable."
            ).Trim();
        if (key == "POST cards/{id}/review")
        {
            var id = operation.Parameters.Single(p => p.Name == "Idempotency-Key");
            id.Schema.Format = "uuid";
            id.Description =
                "One UUID per press. Retries return the original rating, review time, due date and interval with the current card. "
                + "The account keeps it until card or account deletion. Omitting it counts every request.";
        }

        foreach (var response in context.ApiDescription.SupportedResponseTypes)
        {
            if (!operation.Responses.TryGetValue(response.StatusCode.ToString(), out var target))
                continue;
            if (
                response.StatusCode < 300
                && SwaggerResponseExamples.For(response.Type, key) is { } body
            )
                Add(target, "success", "A successful response", body);
        }
        foreach (var (status, response) in operation.Responses)
            if (int.TryParse(status, out var code) && Errors.TryGetValue(code, out var error))
                Add(
                    response,
                    "error",
                    response.Description,
                    new ErrorResponse([ErrorFor(key, code, error)])
                );
    }

    // Real messages of the endpoints; the rest use the general one for their status.
    private static ErrorDetail ErrorFor(
        string key,
        int code,
        (string Code, string Message) fallback
    ) =>
        (code, key) switch
        {
            (403, "POST admin/access" or "POST admin/access/{id}/password-link") => new(
                "ACCESS_DENIED",
                "Only administrators can manage account access."
            ),
            (400, "POST auth/password-link" or "POST auth/password-link/check") => new(
                "INVALID_RESET_LINK",
                "This link is no longer available. Ask the administrator for a new one."
            ),
            (401, "POST auth/password-link") => new(
                "TOTP_REQUIRED",
                "This account uses two-factor authentication: send totpCode."
            ),
            (400, "GET courses") => new(
                "VALIDATION_ERROR",
                "sort: Use 'title', '-title' or 'code'."
            ),
            (
                400,
                "GET topics/{topicId}/cards"
                    or "GET courses/{courseId}/topics/{topicId}/cards"
            ) => new("VALIDATION_ERROR", "state: Use one of: New, Learning, Review, Relearning."),
            (400, "PATCH courses/{id}" or "PATCH topics/{id}") => new(
                "VALIDATION_ERROR",
                "Body: Title cannot be empty."
            ),
            (400, "POST topics/{topicId}/cards") => new(
                "VALIDATION_ERROR",
                "Body: Question is required."
            ),
            (400, "PATCH cards/{id}") => new(
                "VALIDATION_ERROR",
                "Difficulty: Difficulty must be between 1 and 5."
            ),
            (409, "PATCH cards/{id}") => new(
                "CONFLICT",
                "This card has already moved. Open it again in its new topic."
            ),
            (400, "POST topics/{id}/cards/import") => new(
                "ROW_INVALID",
                "Row 2: Question is required."
            ),
            (400, "POST cards/{id}/review") => new(
                "VALIDATION_ERROR",
                "Rating: Rating must be one of: again, hard, good, easy."
            ),
            (409, "POST cards/{id}/review") => new(
                "CONFLICT",
                "This operation ID was already used for a different rating or card."
            ),
            (400, "POST media") => new(
                "VALIDATION_ERROR",
                "Body: Send one valid still WebP picture."
            ),
            (409, "POST media") => new(
                "CONFLICT",
                "A different picture already uses this identifier."
            ),
            (413, "POST media") => new(
                "PAYLOAD_TOO_LARGE",
                "Use at most 4 MiB, 4096 per side, 4194304 pixels and a 64 KiB RGB profile."
            ),
            (400, "POST auth/totp/enable" or "POST auth/totp/disable") => new(
                "TOTP_INVALID",
                "The 6-digit code is not valid."
            ),
            (400, "POST courses" or "POST courses/{courseId}/topics") => new(
                fallback.Code,
                fallback.Message
            ),
            (400, _) => new("BAD_REQUEST", "The request is invalid."),
            (401, "POST auth/login") => new(
                "INVALID_CREDENTIALS",
                "Email or password is incorrect."
            ),
            (401, "POST auth/refresh" or "POST auth/logout") => new(
                "INVALID_REFRESH_TOKEN",
                "Refresh token is not valid."
            ),
            (404, _) => new("NOT_FOUND", $"{Resource(key)} was not found."),
            (409, "DELETE courses/{id}") => new(
                "CONFLICT",
                "Course has topics and cannot be deleted. Delete the topics first."
            ),
            (409, "DELETE topics/{id}") => new(
                "CONFLICT",
                "Topic has cards and cannot be deleted. Delete the cards first."
            ),
            (409, "POST courses/{id}/copy") => new(
                "CONFLICT",
                "You already have a copy of this course."
            ),
            (403, "POST auth/refresh" or "POST auth/logout") => new(
                "CSRF_TOKEN_INVALID",
                "Cookie-authenticated requests need the X-CSRF-Token header matching the recall_csrf cookie."
            ),
            (403, "POST auth/register") => new(
                "SIGN_UP_CLOSED",
                "New accounts are closed for now. You can still sign in with an existing one."
            ),
            (409, "POST auth/register") => new(
                "CONFLICT",
                "A user with email 'learner@example.com' already exists."
            ),
            (409, "POST auth/totp/setup") => new(
                "TOTP_ALREADY_ENABLED",
                "Two-factor authentication is already enabled. Disable it first."
            ),
            (409, "POST auth/totp/enable") => new(
                "TOTP_NOT_PENDING",
                "Call /auth/totp/setup first (and 2FA must not be enabled yet)."
            ),
            (409, "POST auth/totp/disable") => new(
                "TOTP_NOT_ENABLED",
                "Two-factor authentication is not enabled."
            ),
            (415, "POST media") => new(
                "UNSUPPORTED_MEDIA_TYPE",
                "Pictures are sent as image/webp."
            ),
            _ => new(fallback.Code, fallback.Message),
        };

    private static string Resource(string key) =>
        key.Contains("sessions") ? "Session '7c9e6679-7425-40de-944b-e07fc1f90ae7'"
        : key.Contains("media") ? "Media '3f9a1c04b7e2.webp'"
        : key.Contains(" cards/") ? "Card '42'"
        : key.Contains("topics/") ? "Topic '42'"
        : "Course '42'";

    // Examples already set by a more specific filter stay.
    private static void Add(OpenApiResponse response, string name, string summary, object value)
    {
        if (
            !response.Content.TryGetValue("application/json", out var media)
            || media.Examples.Count > 0
        )
            return;
        media.Examples[name] = new OpenApiExample
        {
            Summary = summary,
            Value = SwaggerResponseExamples.Json(value),
        };
    }
}
