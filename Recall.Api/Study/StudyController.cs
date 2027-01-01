using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Recall.Api.Cards;
using Recall.Api.Common;
using Recall.Api.Courses;
using Recall.Api.Topics;

namespace Recall.Api.Study;

/// <summary>Composite reads (course overview, dashboard) and the spaced-repetition
/// review.</summary>
public class StudyController(RecallDbContext db) : ApiControllerBase
{
    [HttpGet("courses/{id:int}/overview")]
    [ProducesResponseType<CourseOverviewDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Overview(int id, CancellationToken ct)
    {
        // One snapshot for all aggregates, so the totals agree with each other
        // even while cards are imported concurrently.
        await using var snapshot = await db.Database.BeginTransactionAsync(
            System.Data.IsolationLevel.RepeatableRead,
            ct
        );
        var course = await db
            .Courses.Include(c => c.Owner)
            .VisibleTo(User)
            .FirstOrDefaultAsync(c => c.Id == id, ct);
        if (course is null)
            return NotFoundError("Course", id);

        var topics = await db
            .Topics.Where(t => t.CourseId == id)
            .OrderBy(t => t.Position)
            .ThenBy(t => t.Id)
            .ToListAsync(ct);
        var topicIds = topics.Select(t => t.Id).ToList();

        // Aggregates computed in SQL instead of loading every card row.
        var cardsAgg = await db
            .Cards.Where(c => topicIds.Contains(c.TopicId))
            .GroupBy(_ => 1)
            .Select(g => new
            {
                Count = g.Count(),
                Due = g.Count(c => c.DueAt != null && c.DueAt <= DateTime.UtcNow),
                Average = g.Average(c => (double?)c.Difficulty) ?? 0,
                Hardest = g.Max(c => (int?)c.Difficulty) ?? 0,
            })
            .FirstOrDefaultAsync(ct);
        var perTopic = await db
            .Cards.Where(c => topicIds.Contains(c.TopicId))
            .GroupBy(c => c.TopicId)
            .Select(g => new
            {
                TopicId = g.Key,
                Count = g.Count(),
                Due = g.Count(c => c.DueAt != null && c.DueAt <= DateTime.UtcNow),
            })
            .ToDictionaryAsync(x => x.TopicId, x => x, ct);
        var perState = await db
            .Cards.Where(c => topicIds.Contains(c.TopicId))
            .GroupBy(c => c.State)
            .Select(g => new { State = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.State.ToString(), x => x.Count, ct);

        // Due counts and states are the owner's progress; other viewers get content totals only.
        var owner = User.OwnsCourse(course);
        var overview = new CourseOverviewDto(
            course.ToDto(),
            topics.Count,
            cardsAgg?.Count ?? 0,
            owner ? cardsAgg?.Due ?? 0 : null,
            owner ? perState : null,
            new DifficultyMixDto(
                cardsAgg is null ? 0 : Math.Round(cardsAgg.Average, 2),
                cardsAgg?.Hardest ?? 0
            ),
            topics
                .Select(t =>
                {
                    perTopic.TryGetValue(t.Id, out var agg);
                    return new TopicOverviewDto(
                        t.Id,
                        t.Title,
                        t.Position,
                        agg?.Count ?? 0,
                        owner ? agg?.Due ?? 0 : null
                    );
                })
                .ToList()
        );

        return Ok(overview);
    }

    [HttpGet("me/dashboard")]
    [ProducesResponseType<DashboardDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Dashboard(CancellationToken ct)
    {
        var userId = CurrentUserId;
        if (userId is null)
            return UnauthorizedError();

        var now = DateTime.UtcNow;
        var ownCourses = await db
            .Courses.AsNoTracking()
            .Where(c => c.OwnerId == userId)
            .Select(c => new
            {
                c.Id,
                c.Code,
                c.Title,
                c.Visibility,
                c.CopiedFromId,
            })
            .ToListAsync(ct);
        var topicCounts = await db
            .Topics.Where(t => t.Course.OwnerId == userId)
            .GroupBy(t => t.CourseId)
            .Select(g => new { CourseId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.CourseId, x => x.Count, ct);
        // Count cards and due states in SQL instead of loading card bodies.
        var cardStats = await db
            .Cards.Where(c => c.Topic.Course.OwnerId == userId)
            .GroupBy(c => new { c.Topic.CourseId, c.State })
            .Select(g => new
            {
                g.Key.CourseId,
                g.Key.State,
                Count = g.Count(),
                Due = g.Count(c => c.DueAt != null && c.DueAt <= now),
            })
            .ToListAsync(ct);

        // Per-course rows for "your courses": most due first, so the next thing to study is on top.
        var byCourse = cardStats.ToLookup(x => x.CourseId);
        var courses = ownCourses
            .Select(c =>
            {
                var rows = byCourse[c.Id];
                return new DashboardCourseDto(
                    c.Id,
                    c.Code,
                    c.Title,
                    c.Visibility.ToString(),
                    c.CopiedFromId,
                    topicCounts.GetValueOrDefault(c.Id),
                    rows.Sum(x => x.Count),
                    rows.Sum(x => x.Due),
                    rows.Where(x => x.State == CardState.New).Sum(x => x.Count),
                    rows.Where(x => x.State is CardState.Learning or CardState.Relearning)
                        .Sum(x => x.Count),
                    rows.Where(x => x.State == CardState.Review).Sum(x => x.Count)
                );
            })
            .OrderByDescending(c => c.DueCount + c.NewCount)
            .ThenBy(c => c.Title)
            .ThenBy(c => c.Id)
            .ToList();

        var dashboard = new DashboardDto(
            cardStats.Sum(x => x.Due),
            cardStats.Where(x => x.State == CardState.New).Sum(x => x.Count),
            cardStats
                .Where(x => x.State is CardState.Learning or CardState.Relearning)
                .Sum(x => x.Count),
            cardStats.Where(x => x.State == CardState.Review).Sum(x => x.Count),
            ownCourses.Count,
            cardStats
                .GroupBy(x => x.State)
                .OrderBy(g => g.Key)
                .ToDictionary(g => g.Key.ToString(), g => g.Sum(x => x.Count)),
            courses
        );

        return Ok(dashboard);
    }

    [HttpGet("review/queue")]
    [ProducesResponseType<ReviewQueueDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Queue(int? limit, int? courseId, CancellationToken ct)
    {
        var userId = CurrentUserId;
        if (userId is null)
            return UnauthorizedError();

        if (limit is < 1 or > 100)
            return ValidationError("limit", "Limit must be between 1 and 100.");
        var size = limit ?? 20;
        // courseId narrows the queue to one of the caller's own courses ("Study this course").
        if (courseId is { } only)
        {
            var course = await db
                .Courses.VisibleTo(User)
                .FirstOrDefaultAsync(c => c.Id == only, ct);
            if (course is null)
                return NotFoundError("Course", only);
            if (course.OwnerId != userId)
                return IsAdmin ? ApiErrors.Forbidden() : Deny(course, "Course", only);
        }
        var now = DateTime.UtcNow;

        var dueCards = await db
            .Cards.Include(c => c.Topic)
            .Where(c =>
                c.Topic.Course.OwnerId == userId
                && (courseId == null || c.Topic.CourseId == courseId)
                && (c.DueAt == null || c.DueAt <= now)
            )
            // New cards (no due date) first, then oldest due; stable tie-break.
            .OrderBy(c => c.DueAt != null)
            .ThenBy(c => c.DueAt)
            .ThenBy(c => c.Id)
            .Take(size)
            .ToListAsync(ct);

        var dtoCards = dueCards
            .Select(c => new ReviewQueueItemDto(
                c.ToDto(withProgress: true),
                new Dictionary<string, Link>
                {
                    ["review"] = Links.Post($"/api/v1/cards/{c.Id}/review"),
                    ["self"] = Links.Self($"/api/v1/cards/{c.Id}"),
                }
            ))
            .ToList();

        return Ok(new ReviewQueueDto(dtoCards, dueCards.Count));
    }

    [HttpPost("cards/{id:int}/review")]
    [ProducesResponseType<CardReviewDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Review(
        int id,
        ReviewRequest req,
        [FromHeader(Name = "Idempotency-Key")] string? key,
        CancellationToken ct
    )
    {
        var userId = CurrentUserId;
        if (userId is null)
            return UnauthorizedError();

        var validRatings = new[] { "again", "hard", "good", "easy" };
        if (!validRatings.Contains(req.Rating))
            return ValidationError("Rating", "Rating must be one of: again, hard, good, easy.");
        Guid operationId = default;
        if (
            key != null
            && (!Guid.TryParseExact(key, "D", out operationId) || operationId == Guid.Empty)
        )
            return ValidationError("Idempotency-Key", "Expected a non-empty UUID.");

        // Each review reads Reps/Ease/Interval and writes the next values: lock the
        // card row first so concurrent reviews apply one after another (no lost update).
        await using var reviewTx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT 1 FROM \"Cards\" WHERE \"Id\" = {id} FOR UPDATE",
            ct
        );
        var card = await db
            .Cards.Include(c => c.Topic)
                .ThenInclude(t => t.Course)
            .FirstOrDefaultAsync(c => c.Id == id, ct);
        if (card is null)
            return NotFoundError("Card", id);
        // Reviews schedule the owner's own study; nobody else, administrators included, may move them.
        if (card.Topic.Course.OwnerId != userId)
            return IsAdmin ? ApiErrors.Forbidden() : Deny(card.Topic.Course, "Card", id);

        // A simultaneous retry waits for the card lock, then sees the first transaction's receipt.
        const string reused = "This operation ID was already used for a different rating or card.";
        if (
            key != null
            && await db.ReviewReceipts.FindAsync([userId.Value, operationId], ct) is { } receipt
        )
        {
            if (receipt.CardId != id || receipt.AppliedRating != req.Rating)
                return ConflictError(reused);
            return Ok(
                new CardReviewDto(
                    card.ToDto(withProgress: true),
                    receipt.AppliedRating,
                    receipt.NextDueAt,
                    receipt.IntervalDays,
                    receipt.ReviewedAt
                )
            );
        }

        // PostgreSQL persists microseconds. The first reply and later reads must agree exactly.
        var now = DateTime.UtcNow;
        now = now.AddTicks(-(now.Ticks % TimeSpan.TicksPerMicrosecond));
        var (state, ease, interval, dueAt, reps, lapses) = Sm2Lite.Schedule(card, req.Rating, now);

        card.State = state;
        card.Ease = ease;
        card.IntervalDays = interval;
        card.DueAt = dueAt;
        card.Reps = reps;
        card.Lapses = lapses;
        card.LastReviewedAt = now;
        card.UpdatedAt = now;

        var result = new CardReviewDto(
            card.ToDto(withProgress: true),
            req.Rating,
            dueAt,
            interval,
            now
        );
        if (key != null)
            db.ReviewReceipts.Add(
                new ReviewReceipt
                {
                    UserId = userId.Value,
                    OperationId = operationId,
                    CardId = id,
                    AppliedRating = req.Rating,
                    NextDueAt = dueAt,
                    IntervalDays = interval,
                    ReviewedAt = now,
                }
            );
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException e)
            when (e.InnerException
                    is PostgresException
                    {
                        SqlState: PostgresErrorCodes.UniqueViolation,
                        ConstraintName: "PK_ReviewReceipts"
                    }
            )
        {
            // Different cards have different locks. Roll this transaction back if they raced for one key.
            return ConflictError(reused);
        }
        await reviewTx.CommitAsync(ct);
        return Ok(result);
    }
}
