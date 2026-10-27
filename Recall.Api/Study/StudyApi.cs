using System.Security.Claims;
using Microsoft.EntityFrameworkCore;

namespace Recall.Api;

public static class StudyApi
{
    public static void MapStudyApi(this RouteGroupBuilder api)
    {
        // ---- Composite reads ----

        api.MapGet(
                "/courses/{id:int}/overview",
                async (RecallDbContext db, ClaimsPrincipal user, int id) =>
                {
                    var course = await ApiHelpers
                        .ScopeCourses(db, user)
                        .FirstOrDefaultAsync(c => c.Id == id);
                    if (course is null)
                        return ApiHelpers.NotFound("Course", id);

                    var topics = await db
                        .Topics.Where(t => t.CourseId == id)
                        .OrderBy(t => t.Position)
                        .ToListAsync();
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
                        .FirstOrDefaultAsync();
                    var perTopic = await db
                        .Cards.Where(c => topicIds.Contains(c.TopicId))
                        .GroupBy(c => c.TopicId)
                        .Select(g => new
                        {
                            TopicId = g.Key,
                            Count = g.Count(),
                            Due = g.Count(c => c.DueAt != null && c.DueAt <= DateTime.UtcNow),
                        })
                        .ToDictionaryAsync(x => x.TopicId, x => x);
                    var perState = await db
                        .Cards.Where(c => topicIds.Contains(c.TopicId))
                        .GroupBy(c => c.State)
                        .Select(g => new { State = g.Key, Count = g.Count() })
                        .ToDictionaryAsync(x => x.State.ToString(), x => x.Count);

                    var overview = new CourseOverviewDto(
                        course.ToDto(),
                        topics.Count,
                        cardsAgg?.Count ?? 0,
                        cardsAgg?.Due ?? 0,
                        perState,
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
                                    agg?.Due ?? 0
                                );
                            })
                            .ToList()
                    );

                    return Results.Ok(overview);
                }
            )
            .Produces<CourseOverviewDto>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound);

        api.MapGet(
                "/me/dashboard",
                async (RecallDbContext db, ClaimsPrincipal user) =>
                {
                    var userId = user.UserId();
                    if (userId is null)
                        return ApiHelpers.Unauthorized();

                    var ownCourseIds = await db
                        .Courses.Where(c => c.OwnerId == userId)
                        .Select(c => c.Id)
                        .ToListAsync();
                    var ownTopicIds = await db
                        .Topics.Where(t => ownCourseIds.Contains(t.CourseId))
                        .Select(t => t.Id)
                        .ToListAsync();
                    var cards = await db
                        .Cards.Where(c => ownTopicIds.Contains(c.TopicId))
                        .ToListAsync();
                    var now = DateTime.UtcNow;

                    var dashboard = new DashboardDto(
                        cards.Count(c => c.DueAt != null && c.DueAt <= now),
                        cards.Count(c => c.State == CardState.New),
                        cards.Count(c =>
                            c.State == CardState.Learning || c.State == CardState.Relearning
                        ),
                        cards.Count(c => c.State == CardState.Review),
                        ownCourseIds.Count,
                        cards
                            .GroupBy(c => c.State.ToString())
                            .ToDictionary(g => g.Key, g => g.Count())
                    );

                    return Results.Ok(dashboard);
                }
            )
            .Produces<DashboardDto>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status401Unauthorized);

        // ---- Review feature ----

        api.MapGet(
                "/review/queue",
                async (RecallDbContext db, ClaimsPrincipal user, int? limit) =>
                {
                    var userId = user.UserId();
                    if (userId is null)
                        return ApiHelpers.Unauthorized();

                    var size = Math.Clamp(limit ?? 20, 1, 100);
                    var ownCourseIds = await db
                        .Courses.Where(c => c.OwnerId == userId)
                        .Select(c => c.Id)
                        .ToListAsync();
                    var ownTopicIds = await db
                        .Topics.Where(t => ownCourseIds.Contains(t.CourseId))
                        .Select(t => t.Id)
                        .ToListAsync();
                    var now = DateTime.UtcNow;

                    var dueCards = await db
                        .Cards.Include(c => c.Topic)
                        .Where(c =>
                            ownTopicIds.Contains(c.TopicId) && (c.DueAt == null || c.DueAt <= now)
                        )
                        // New cards (no due date) first, then oldest due; stable tie-break.
                        .OrderBy(c => c.DueAt != null)
                        .ThenBy(c => c.DueAt)
                        .ThenBy(c => c.Id)
                        .Take(size)
                        .ToListAsync();

                    var dtoCards = dueCards
                        .Select(c => new ReviewQueueItemDto(
                            c.ToDto(),
                            new Dictionary<string, Link>
                            {
                                ["review"] = Links.Post($"/api/v1/cards/{c.Id}/review"),
                                ["self"] = Links.Self($"/api/v1/cards/{c.Id}"),
                            }
                        ))
                        .ToList();

                    return Results.Ok(new ReviewQueueDto(dtoCards, dueCards.Count));
                }
            )
            .Produces<ReviewQueueDto>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status401Unauthorized);

        api.MapPost(
                "/cards/{id:int}/review",
                async (RecallDbContext db, ClaimsPrincipal user, int id, ReviewRequest req) =>
                {
                    var userId = user.UserId();
                    if (userId is null)
                        return ApiHelpers.Unauthorized();

                    // Lock the card row first, then read it: concurrent reviews of one card run
                    // one after another, each scheduling from the state the previous one saved.
                    await using var reviewTx = await db.Database.BeginTransactionAsync();
                    await db.Database.ExecuteSqlInterpolatedAsync(
                        $"SELECT 1 FROM \"Cards\" WHERE \"Id\" = {id} FOR UPDATE"
                    );

                    var card = await db
                        .Cards.Include(c => c.Topic)
                            .ThenInclude(t => t!.Course)
                                .ThenInclude(c => c!.Owner)
                        .FirstOrDefaultAsync(c => c.Id == id);
                    if (card is null)
                        return ApiHelpers.NotFound("Card", id);
                    if (card.Topic!.Course!.OwnerId != userId && !user.IsAdmin())
                        return ApiHelpers.Deny(card.Topic.Course, "Card", id);

                    // Pattern match instead of a per-request array (CA1861); null fails it too.
                    if (req.Rating is not ("again" or "hard" or "good" or "easy"))
                        return ApiHelpers.ValidationError(
                            "Rating",
                            "Rating must be one of: again, hard, good, easy."
                        );

                    var now = DateTime.UtcNow;
                    var (state, ease, interval, dueAt, reps, lapses) = Sm2Lite.Schedule(
                        card,
                        req.Rating,
                        now
                    );

                    card.State = state;
                    card.Ease = ease;
                    card.IntervalDays = interval;
                    card.DueAt = dueAt;
                    card.Reps = reps;
                    card.Lapses = lapses;
                    card.LastReviewedAt = now;
                    card.UpdatedAt = now;

                    await db.SaveChangesAsync();
                    await reviewTx.CommitAsync();

                    return Results.Ok(new CardReviewDto(card.ToDto(), req.Rating, dueAt, interval));
                }
            )
            .Produces<CardReviewDto>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status400BadRequest)
            .Produces<ErrorResponse>(StatusCodes.Status401Unauthorized)
            .Produces<ErrorResponse>(StatusCodes.Status403Forbidden)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound)
            .Produces<ErrorResponse>(StatusCodes.Status409Conflict);
    }
}

public record ReviewRequest(string Rating);

// Typed composite/review responses: runtime returns these records and the
// OpenAPI contract gets real success-response schemas from the same shapes.
public record DifficultyMixDto(double Average, int Hardest);

public record TopicOverviewDto(int Id, string Title, int Position, int CardCount, int DueCount);

public record CourseOverviewDto(
    CourseDto Course,
    int TopicCount,
    int CardCount,
    int DueCount,
    Dictionary<string, int> StateBreakdown,
    DifficultyMixDto DifficultyMix,
    List<TopicOverviewDto> Topics
);

public record DashboardDto(
    int DueToday,
    int NewCount,
    int LearningCount,
    int ReviewCount,
    int CourseCount,
    Dictionary<string, int> StateBreakdown
);

public record ReviewQueueItemDto(CardDto Card, Dictionary<string, Link> Links);

public record ReviewQueueDto(List<ReviewQueueItemDto> Data, int Count);

public record CardReviewDto(
    CardDto Card,
    string AppliedRating,
    DateTime NextDueAt,
    int IntervalDays
);
