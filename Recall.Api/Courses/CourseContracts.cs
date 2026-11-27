using Recall.Api.Common;

namespace Recall.Api.Courses;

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
    DateTime UpdatedAt,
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
            CourseLinks(c.Id)
        );

    /// <summary>Hypermedia: what a client can do next with this course.</summary>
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
