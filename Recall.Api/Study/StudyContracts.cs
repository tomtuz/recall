using Recall.Api.Cards;
using Recall.Api.Common;
using Recall.Api.Courses;

namespace Recall.Api.Study;

public record ReviewRequest(string Rating);

// Typed composite/review responses: runtime returns these records and the
// OpenAPI contract gets real success-response schemas from the same shapes.
public record DifficultyMixDto(double Average, int Hardest);

// DueCount and StateBreakdown describe the owner's progress: null for other viewers.
public record TopicOverviewDto(int Id, string Title, int Position, int CardCount, int? DueCount);

public record CourseOverviewDto(
    CourseDto Course,
    int TopicCount,
    int CardCount,
    int? DueCount,
    Dictionary<string, int>? StateBreakdown,
    DifficultyMixDto DifficultyMix,
    List<TopicOverviewDto> Topics
);

public record DashboardCourseDto(
    int Id,
    string Code,
    string Title,
    string Visibility,
    int? CopiedFromId,
    int TopicCount,
    int CardCount,
    int DueCount,
    int NewCount,
    int LearningCount,
    int ReviewCount
);

public record DashboardDto(
    int DueToday,
    int NewCount,
    int LearningCount,
    int ReviewCount,
    int CourseCount,
    Dictionary<string, int> StateBreakdown,
    List<DashboardCourseDto> Courses
);

public record ReviewQueueItemDto(CardDto Card, Dictionary<string, Link> Links);

public record ReviewQueueDto(List<ReviewQueueItemDto> Data, int Count);

// Card is current. The other fields describe the original press, even after a later review.
public record CardReviewDto(
    CardDto Card,
    string AppliedRating,
    DateTime NextDueAt,
    int IntervalDays,
    DateTime ReviewedAt
);
