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
    DateTime UpdatedAt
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
            c.UpdatedAt
        );
}
