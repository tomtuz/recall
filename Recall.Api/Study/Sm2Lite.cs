using Recall.Api.Cards;

namespace Recall.Api.Study;

/// <summary>
/// SM-2-lite: my own simplified variant of SM-2.
/// Each answer maps to the next interval; ease is clamped to [1.3, 2.5] and
/// intervals to at most 180 days. All state transitions are decided server-side.
/// </summary>
public static class Sm2Lite
{
    public const int MaxIntervalDays = 180;
    public const double MinEase = 1.3;
    public const double MaxEase = 2.5;

    /// <summary>Applies a rating to a card and returns the updated SRS values.</summary>
    public static (
        CardState State,
        double Ease,
        int IntervalDays,
        DateTime DueAt,
        int Reps,
        int Lapses
    ) Schedule(Card card, string rating, DateTime nowUtc)
    {
        // Clamp stored ease at entry so out-of-range persisted values cannot propagate.
        var ease = Math.Clamp(card.Ease, MinEase, MaxEase);
        var reps = card.Reps;
        var lapses = card.Lapses;

        int interval;
        CardState state;

        switch (rating)
        {
            case "again":
                lapses += 1;
                state = CardState.Relearning;
                interval = 0; // same day
                ease = Math.Clamp(ease - 0.2, MinEase, MaxEase);
                break;
            case "hard":
                state =
                    card.State == CardState.Learning || card.State == CardState.Relearning
                        ? CardState.Learning
                        : CardState.Review;
                interval = Math.Max(1, (int)Math.Round(card.IntervalDays * 1.2));
                ease = Math.Clamp(ease - 0.15, MinEase, MaxEase);
                break;
            case "good":
                state = CardState.Review; // "good" always graduates/continues review
                interval = reps == 0 ? 1 : Math.Max(1, (int)Math.Round(card.IntervalDays * ease));
                break;
            case "easy":
                state = CardState.Review;
                interval =
                    reps == 0 ? 3 : Math.Max(1, (int)Math.Round(card.IntervalDays * ease * 1.3));
                ease = Math.Clamp(ease + 0.15, MinEase, MaxEase);
                break;
            default:
                throw new ArgumentException($"Unknown rating '{rating}'.", nameof(rating));
        }

        interval = Math.Min(interval, MaxIntervalDays);
        var dueAt = interval == 0 ? nowUtc : nowUtc.AddDays(interval);
        return (state, ease, interval, dueAt, reps + 1, lapses);
    }
}
