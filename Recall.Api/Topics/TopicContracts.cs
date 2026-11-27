using Recall.Api.Common;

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
    DateTime UpdatedAt,
    Dictionary<string, Link> Links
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
            t.UpdatedAt,
            new()
            {
                ["self"] = Links.Self($"/api/v1/topics/{t.Id}"),
                ["update"] = Links.Patch($"/api/v1/topics/{t.Id}"),
                ["delete"] = Links.Delete($"/api/v1/topics/{t.Id}"),
                ["course"] = Links.Self($"/api/v1/courses/{t.CourseId}"),
                ["cards"] = Links.Self($"/api/v1/topics/{t.Id}/cards"),
                ["createCard"] = Links.Post($"/api/v1/topics/{t.Id}/cards"),
            }
        );
}
