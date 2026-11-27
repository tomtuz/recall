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
    string? Tags
);

public record CardImportItem(
    string Question,
    string Answer,
    string? Hint,
    int? Difficulty,
    string? Tags
);

public record CardImportRequest(List<CardImportItem> Cards);

public record CardDto(
    int Id,
    int TopicId,
    string TopicTitle,
    string Question,
    string Answer,
    string? Hint,
    int Difficulty,
    string Tags,
    string State,
    double Ease,
    int IntervalDays,
    int Reps,
    int Lapses,
    DateTime? DueAt,
    DateTime? LastReviewedAt,
    DateTime CreatedAt,
    DateTime UpdatedAt
);

public record CardImportDto(int Imported, List<CardDto> Cards);

public static class CardMappings
{
    public static CardDto ToDto(this Card c) =>
        new(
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
            c.UpdatedAt
        );
}
