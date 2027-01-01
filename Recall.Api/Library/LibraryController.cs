using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Auth;
using Recall.Api.Cards;
using Recall.Api.Common;
using Recall.Api.Courses;
using Recall.Api.Study;

namespace Recall.Api.Library;

/// <summary>Everything the caller may read in one snapshot: courses, topics, cards, and progress on
/// the caller's own courses.</summary>
public class LibraryController(RecallDbContext db, SignUp signUp) : ApiControllerBase
{
    private static readonly string[] Ratings = ["again", "hard", "good", "easy"];

    [HttpGet("library")]
    [ProducesResponseType<LibraryDto>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        var userId = CurrentUserId;
        // By id: PostgreSQL gives changed rows last, so a list without an order moves after each edit.
        var courses = await db
            .Courses.VisibleTo(User)
            .AsNoTracking()
            .OrderBy(c => c.Id)
            .ToListAsync(ct);
        var courseIds = courses.Select(c => c.Id).ToList();
        var owned = courses.Where(c => c.OwnerId == userId).Select(c => c.Id).ToHashSet();
        var topics = await db
            .Topics.AsNoTracking()
            .Where(t => courseIds.Contains(t.CourseId))
            .OrderBy(t => t.Id)
            .ToListAsync(ct);
        var courseOfTopic = topics.ToDictionary(t => t.Id, t => t.CourseId);
        var topicIds = courseOfTopic.Keys.ToList();
        var cards = await db
            .Cards.AsNoTracking()
            .Where(c => topicIds.Contains(c.TopicId))
            .OrderByDescending(c => c.CreatedAt)
            .ThenByDescending(c => c.Id)
            .ToListAsync(ct);
        var now = DateTime.UtcNow;

        var ownerIds = courses.Select(c => c.OwnerId).Append(userId ?? 0).Distinct().ToList();
        var people = await db
            .Users.AsNoTracking()
            .Where(u => ownerIds.Contains(u.Id))
            .Select(u => new
            {
                u.Id,
                u.DisplayName,
                u.Icon,
                u.Email,
                u.Role,
                u.TotpEnabled,
                u.ShareDiagnostics,
            })
            .ToListAsync(ct);
        var me = people.FirstOrDefault(u => u.Id == userId);

        return Ok(
            new LibraryDto(
                me is null
                    ? null
                    : new LibraryMeDto(
                        me.Id,
                        me.DisplayName,
                        me.Email,
                        me.Role,
                        me.Icon,
                        me.TotpEnabled,
                        me.ShareDiagnostics
                    ),
                people
                    .Select(u => new LibraryUserDto(
                        u.Id,
                        u.DisplayName,
                        u.Icon,
                        u.Role == "Administrator"
                    ))
                    .ToList(),
                courses
                    .Select(c => new LibraryCourseDto(
                        c.Id,
                        c.Code,
                        c.Title,
                        c.Description,
                        c.Visibility.ToString(),
                        c.OwnerId,
                        c.CopiedFromId,
                        c.Icon,
                        Milliseconds(c.UpdatedAt),
                        c.AdminChangedAt is { } at && (IsAdmin || User.OwnsCourse(c))
                            ? Milliseconds(at)
                            : null,
                        c.Promoted
                    ))
                    .ToList(),
                topics
                    .Select(t => new LibraryTopicDto(
                        t.Id,
                        t.CourseId,
                        t.Title,
                        t.Summary,
                        t.Position
                    ))
                    .ToList(),
                cards
                    .Select(c => ToLibraryCard(c, owned.Contains(courseOfTopic[c.TopicId]), now))
                    .ToList(),
                signUp.Open
            )
        );
    }

    private static long Milliseconds(DateTime utc) =>
        new DateTimeOffset(utc, TimeSpan.Zero).ToUnixTimeMilliseconds();

    private static LibraryCardDto ToLibraryCard(Card c, bool progress, DateTime now)
    {
        if (!progress)
            return new(
                c.Id,
                c.TopicId,
                c.Question,
                c.Answer,
                c.Hint ?? "",
                c.Difficulty,
                c.Tags,
                null,
                null,
                null,
                null,
                null
            );
        // whole days until due, rounded up: 0 or less is due now
        int? dueInDays =
            c.State == CardState.New || c.DueAt is null
                ? null
                : (int)Math.Ceiling((c.DueAt.Value - now).TotalDays);
        var next = Ratings.ToDictionary(r => r, r => Sm2Lite.Schedule(c, r, now).IntervalDays);
        return new(
            c.Id,
            c.TopicId,
            c.Question,
            c.Answer,
            c.Hint ?? "",
            c.Difficulty,
            c.Tags,
            c.State.ToString(),
            dueInDays,
            c.IntervalDays,
            c.Reps,
            next
        );
    }
}
