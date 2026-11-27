namespace Recall.Api.Topics;

public record TopicCreateRequest(string Title, string? Summary, int? Position);

public record TopicUpdateRequest(string? Title, string? Summary, int? Position);

public record TopicDto(
    int Id,
    int CourseId,
    string CourseTitle,
    string Title,
    int Position,
    string Summary,
    DateTime CreatedAt,
    DateTime UpdatedAt
);

public static class TopicMappings
{
    public static TopicDto ToDto(this Topic t) =>
        new(
            t.Id,
            t.CourseId,
            t.Course.Title,
            t.Title,
            t.Position,
            t.Summary,
            t.CreatedAt,
            t.UpdatedAt
        );
}
