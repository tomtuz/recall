using Recall.Api.Topics;

namespace Recall.Api.Cards;

public enum CardState
{
    New = 0,
    Learning = 1,
    Review = 2,
    Relearning = 3,
}

public class Card
{
    public int Id { get; set; }
    public int TopicId { get; set; }
    public Topic Topic { get; set; } = null!;
    public string Question { get; set; } = "";
    public string Answer { get; set; } = "";
    public string? Hint { get; set; }
    public int Difficulty { get; set; } = 3; // 1-5, subjective difficulty estimate
    public string Tags { get; set; } = ""; // comma-separated
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    // SRS state (SM-2-lite) — updated only by the server on review
    public CardState State { get; set; } = CardState.New;
    public double Ease { get; set; } = 2.5;
    public int IntervalDays { get; set; }
    public int Reps { get; set; }
    public int Lapses { get; set; }
    public DateTime? DueAt { get; set; }
    public DateTime? LastReviewedAt { get; set; }
}
