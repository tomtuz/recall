using Recall.Api.Common;

namespace Recall.Api.Cards;

public record CardCreateRequest(
    string Question,
    string Answer,
    string? Hint,
    int? Difficulty,
    string? Tags
);

public record CardUpdateRequest(
    string? Question,
    string? Answer,
    string? Hint,
    int? Difficulty,
    string? Tags,
    int? TopicId = null,
    int? FromTopicId = null
);

public record CardImportItem(
    string Question,
    string Answer,
    string? Hint,
    int? Difficulty,
    string? Tags
);

public record CardImportRequest(List<CardImportItem> Cards);

/// <summary>Review fields (State … LastReviewedAt) are the course owner's study progress:
/// they are null for everyone else, guests and administrators included.</summary>
public record CardDto(
    int Id,
    int TopicId,
    string TopicTitle,
    string Question,
    string Answer,
    string? Hint,
    int Difficulty,
    string Tags,
    string? State,
    double? Ease,
    int? IntervalDays,
    int? Reps,
    int? Lapses,
    DateTime? DueAt,
    DateTime? LastReviewedAt,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    Dictionary<string, Link> Links
);

public record CardImportDto(int Imported, List<CardDto> Cards);

public static class CardMappings
{
    /// <summary>withProgress: the caller owns the card's course (see
    /// CourseAccess.OwnsCourse).</summary>
    public static CardDto ToDto(this Card c, bool withProgress) =>
        withProgress
            ? new(
                c.Id,
                c.TopicId,
                c.Topic.Title,
                c.Question,
                c.Answer,
                c.Hint,
                c.Difficulty,
                c.Tags,
                c.State.ToString(),
                c.Ease,
                c.IntervalDays,
                c.Reps,
                c.Lapses,
                c.DueAt,
                c.LastReviewedAt,
                c.CreatedAt,
                c.UpdatedAt,
                CardLinks(c.Id, c.TopicId)
            )
            : new(
                c.Id,
                c.TopicId,
                c.Topic.Title,
                c.Question,
                c.Answer,
                c.Hint,
                c.Difficulty,
                c.Tags,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                c.CreatedAt,
                c.UpdatedAt,
                CardLinks(c.Id, c.TopicId)
            );

    /// <summary>Hypermedia: what a client can do next.</summary>
    public static Dictionary<string, Link> CardLinks(int id, int topicId) =>
        new()
        {
            ["self"] = Links.Self($"/api/v1/cards/{id}"),
            ["update"] = Links.Patch($"/api/v1/cards/{id}"),
            ["delete"] = Links.Delete($"/api/v1/cards/{id}"),
            ["topic"] = Links.Self($"/api/v1/topics/{topicId}"),
            ["review"] = Links.Post($"/api/v1/cards/{id}/review"),
        };
}
