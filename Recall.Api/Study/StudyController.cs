using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Cards;
using Recall.Api.Common;
using Recall.Api.Courses;
using Recall.Api.Data;

namespace Recall.Api.Study;

/// <summary>Composite reads (course overview, dashboard) and the spaced-repetition review.</summary>
public class StudyController(RecallDbContext db) : ApiControllerBase
{
    [HttpGet("courses/{id:int}/overview")]
    [ProducesResponseType<CourseOverviewDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Overview(int id)
    {
        var course = await db
            .Courses.Include(c => c.Owner)
            .VisibleTo(User)
            .FirstOrDefaultAsync(c => c.Id == id);
        if (course is null)
            return NotFoundError("Course", id);

        var topics = await db
            .Topics.Where(t => t.CourseId == id)
            .OrderBy(t => t.Position)
            .ToListAsync();
        var cards = db.Cards.Where(c => c.Topic.CourseId == id);
        var now = DateTime.UtcNow;

        // Aggregates computed in SQL instead of loading every card row.
        var totals = await cards
            .GroupBy(_ => 1)
            .Select(g => new
            {
                Count = g.Count(),
                Due = g.Count(c => c.DueAt != null && c.DueAt <= now),
                Average = g.Average(c => (double?)c.Difficulty) ?? 0,
                Hardest = g.Max(c => (int?)c.Difficulty) ?? 0,
            })
            .FirstOrDefaultAsync();
        var perTopic = await cards
            .GroupBy(c => c.TopicId)
            .Select(g => new
            {
                TopicId = g.Key,
                Count = g.Count(),
                Due = g.Count(c => c.DueAt != null && c.DueAt <= now),
            })
            .ToDictionaryAsync(x => x.TopicId);
        var perState = await cards
            .GroupBy(c => c.State)
            .Select(g => new { State = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.State.ToString(), x => x.Count);

        var topicRows = topics.Select(t =>
        {
            perTopic.TryGetValue(t.Id, out var agg);
            return new TopicOverviewDto(t.Id, t.Title, t.Position, agg?.Count ?? 0, agg?.Due ?? 0);
        });
        return Ok(
            new CourseOverviewDto(
                course.ToDto(),
                topics.Count,
                totals?.Count ?? 0,
                totals?.Due ?? 0,
                perState,
                new DifficultyMixDto(
                    totals is null ? 0 : Math.Round(totals.Average, 2),
                    totals?.Hardest ?? 0
                ),
                [.. topicRows]
            )
        );
    }

    [HttpGet("me/dashboard")]
    [ProducesResponseType<DashboardDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Dashboard()
    {
        if (CurrentUserId is not { } userId)
            return UnauthorizedError();

        var courseCount = await db.Courses.CountAsync(c => c.OwnerId == userId);
        var cards = await OwnCards(userId).ToListAsync();
        var now = DateTime.UtcNow;

        return Ok(
            new DashboardDto(
                cards.Count(c => c.DueAt != null && c.DueAt <= now),
                cards.Count(c => c.State == CardState.New),
                cards.Count(c => c.State is CardState.Learning or CardState.Relearning),
                cards.Count(c => c.State == CardState.Review),
                courseCount,
                cards.GroupBy(c => c.State.ToString()).ToDictionary(g => g.Key, g => g.Count())
            )
        );
    }

    [HttpGet("review/queue")]
    [ProducesResponseType<ReviewQueueDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> ReviewQueue(int? limit)
    {
        if (CurrentUserId is not { } userId)
            return UnauthorizedError();
        if (limit is < 1 or > 100)
            return ValidationError("limit", "Limit must be between 1 and 100.");

        var now = DateTime.UtcNow;
        var dueCards = await OwnCards(userId)
            .Include(c => c.Topic)
            .Where(c => c.DueAt == null || c.DueAt <= now)
            // New cards (no due date) first, then the oldest due; stable tie-break.
            .OrderBy(c => c.DueAt != null)
            .ThenBy(c => c.DueAt)
            .ThenBy(c => c.Id)
            .Take(Math.Clamp(limit ?? 20, 1, 100))
            .ToListAsync();

        var items = dueCards
            .Select(c => new ReviewQueueItemDto(
                c.ToDto(),
                new Dictionary<string, Link>
                {
                    ["review"] = Links.Post($"/api/v1/cards/{c.Id}/review"),
                    ["self"] = Links.Self($"/api/v1/cards/{c.Id}"),
                }
            ))
            .ToList();
        return Ok(new ReviewQueueDto(items, items.Count));
    }

    [HttpPost("cards/{id:int}/review")]
    [ProducesResponseType<CardReviewDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Review(int id, ReviewRequest req)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        // Lock the card row first, then read it: concurrent reviews of one card run
        // one after another, each scheduling from the state the previous one saved.
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT 1 FROM \"Cards\" WHERE \"Id\" = {id} FOR UPDATE"
        );

        var card = await db
            .Cards.Include(c => c.Topic)
                .ThenInclude(t => t.Course)
            .FirstOrDefaultAsync(c => c.Id == id);
        if (card is null)
            return NotFoundError("Card", id);
        if (!card.Topic.Course.IsEditableBy(User))
            return Deny(card.Topic.Course, "Card", id);

        // A pattern instead of a per-request array (CA1861); null fails it too.
        if (req.Rating is not ("again" or "hard" or "good" or "easy"))
            return ValidationError("Rating", "Rating must be one of: again, hard, good, easy.");

        var now = DateTime.UtcNow;
        var (state, ease, interval, dueAt, reps, lapses) = Sm2Lite.Schedule(card, req.Rating, now);
        card.State = state;
        card.Ease = ease;
        card.IntervalDays = interval;
        card.DueAt = dueAt;
        card.Reps = reps;
        card.Lapses = lapses;
        card.LastReviewedAt = now;
        card.UpdatedAt = now;

        await db.SaveChangesAsync();
        await transaction.CommitAsync();

        return Ok(new CardReviewDto(card.ToDto(), req.Rating, dueAt, interval));
    }

    /// <summary>Cards in the courses the user owns.</summary>
    private IQueryable<Card> OwnCards(int userId) =>
        db.Cards.Where(c => c.Topic.Course.OwnerId == userId);
}
