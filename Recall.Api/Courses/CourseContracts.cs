using Recall.Api.Common;

namespace Recall.Api.Courses;

public record CourseCreateRequest(
    string Title,
    string? Description,
    string? Visibility,
    string? Icon = null
);

/// <summary>Promoted: administrators only, and only for a public course.</summary>
public record CourseUpdateRequest(
    string? Title,
    string? Description,
    string? Visibility,
    string? Icon = null,
    bool? Promoted = null
);

/// <summary>Flat DTO shapes returned by the API — decoupled from EF entities.</summary>
public record CourseDto(
    int Id,
    string Code,
    string Title,
    string Description,
    string Visibility,
    int OwnerId,
    string OwnerName,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    int? CopiedFromId,
    string? Icon,
    bool Promoted,
    Dictionary<string, Link> Links
);

public static class CourseMappings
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
            c.UpdatedAt,
            c.CopiedFromId,
            c.Icon,
            c.Promoted,
            CourseLinks(c.Id)
        );

    /// <summary>Hypermedia: what a client can do next.</summary>
    public static Dictionary<string, Link> CourseLinks(int id) =>
        new()
        {
            ["self"] = Links.Self($"/api/v1/courses/{id}"),
            ["update"] = Links.Patch($"/api/v1/courses/{id}"),
            ["delete"] = Links.Delete($"/api/v1/courses/{id}"),
            ["topics"] = Links.Self($"/api/v1/courses/{id}/topics"),
            ["createTopic"] = Links.Post($"/api/v1/courses/{id}/topics"),
            ["overview"] = Links.Self($"/api/v1/courses/{id}/overview"),
        };
}
