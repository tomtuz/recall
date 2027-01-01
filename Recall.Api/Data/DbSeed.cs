using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Auth;
using Recall.Api.Cards;
using Recall.Api.Courses;
using Recall.Api.Topics;

namespace Recall.Api.Data;

/// <summary>
/// Development demo data from the embedded SeedData/demo-seed.json: users of every role,
/// public and private courses, an empty course, an empty topic and cards in every review
/// state. Rows are added in file order, so ids are stable (course 1 = Web Application Design).
/// </summary>
public static class DbSeed
{
    private sealed record SeedFile(List<SeedUser> Users, List<SeedCourse> Courses);

    private sealed record SeedUser(
        string Key,
        string Email,
        string Name,
        string Role,
        string Password
    );

    private sealed record SeedCourse(
        string Owner,
        string Title,
        string Description,
        string Visibility,
        int CreatedDaysAgo,
        List<SeedTopic> Topics
    );

    private sealed record SeedTopic(string Title, string Summary, List<SeedCard> Cards);

    private sealed record SeedCard(
        string Q,
        string A,
        string? Hint,
        int Difficulty,
        string Tags,
        string Srs
    );

    // A password hash is slow on purpose. Tests fill over a hundred databases in one process with the
    // same public demo passwords, so each of those is hashed once.
    private static readonly ConcurrentDictionary<(string Email, string Password), string> Hashes =
        new();

    public static async Task EnsureSeededAsync(RecallDbContext db)
    {
        if (db.Users.Any() || db.Courses.Any())
            return;

        using var stream =
            typeof(DbSeed).Assembly.GetManifestResourceStream("Recall.Api.SeedData.demo-seed.json")
            ?? throw new InvalidOperationException("Embedded SeedData/demo-seed.json is missing.");
        var seed =
            JsonSerializer.Deserialize<SeedFile>(stream, JsonSerializerOptions.Web)
            ?? throw new InvalidOperationException("SeedData/demo-seed.json is empty.");

        var now = DateTime.UtcNow;
        var hasher = new PasswordHasher();
        var users = seed.Users.ToDictionary(
            u => u.Key,
            u => new AppUser
            {
                Email = u.Email,
                DisplayName = u.Name,
                Role = u.Role,
                PasswordHash = Hashes.GetOrAdd((u.Email, u.Password), _ => hasher.Hash(u.Password)),
                CreatedAt = now.AddDays(-90),
            }
        );
        var courses = new List<Course>();
        var topics = new List<Topic>();
        var cards = new List<Card>();
        foreach (var c in seed.Courses)
        {
            var created = now.AddDays(-c.CreatedDaysAgo);
            var course = new Course
            {
                Title = c.Title,
                Description = c.Description,
                Owner = users[c.Owner],
                Visibility = Enum.Parse<CourseVisibility>(c.Visibility),
                CreatedAt = created,
                UpdatedAt = created,
            };
            courses.Add(course);
            foreach (var (t, position) in c.Topics.Select((t, i) => (t, i + 1)))
            {
                var topic = new Topic
                {
                    Course = course,
                    Title = t.Title,
                    Summary = t.Summary,
                    Position = position,
                    CreatedAt = created,
                    UpdatedAt = created,
                };
                topics.Add(topic);
                cards.AddRange(
                    t.Cards.Select(k =>
                        ApplySrs(
                            new Card
                            {
                                Topic = topic,
                                Question = k.Q,
                                Answer = k.A,
                                Hint = k.Hint,
                                Difficulty = k.Difficulty,
                                Tags = k.Tags,
                                CreatedAt = created,
                                UpdatedAt = created,
                            },
                            k.Srs,
                            now
                        )
                    )
                );
            }
        }

        // Same add order as the ids the tests and docs rely on: users, courses, topics, cards.
        db.Users.AddRange(users.Values);
        db.Courses.AddRange(courses);
        db.Topics.AddRange(topics);
        db.Cards.AddRange(cards);
        await CourseCodes.SaveNewAsync(db);
    }

    /// <summary>
    /// An optional deck of your own (SeedData/study-deck.json, one course in the shape of demo-seed.json)
    /// for one owner. Runs on every start: it creates the course once (matched by its title), then adds
    /// only new topics and cards, so review progress on existing cards is never touched.
    /// </summary>
    public static async Task EnsureStudyDeckAsync(RecallDbContext db, string ownerEmail)
    {
        var owner = db.Users.FirstOrDefault(u => u.Email == ownerEmail);
        if (owner is null)
            return;
        using var stream = typeof(DbSeed).Assembly.GetManifestResourceStream(
            "Recall.Api.SeedData.study-deck.json"
        );
        if (stream is null)
            return;
        var deck =
            JsonSerializer.Deserialize<SeedCourse>(stream, JsonSerializerOptions.Web)
            ?? throw new InvalidOperationException("SeedData/study-deck.json is empty.");

        var now = DateTime.UtcNow;
        var course = db
            .Courses.Include(c => c.Topics)
                .ThenInclude(t => t.Cards)
            .OrderBy(c => c.Id)
            .FirstOrDefault(c => c.OwnerId == owner.Id && c.Title == deck.Title);
        if (course is null)
        {
            course = new Course
            {
                Title = deck.Title,
                Description = deck.Description,
                Owner = owner,
                Visibility = Enum.Parse<CourseVisibility>(deck.Visibility),
                CreatedAt = now,
                UpdatedAt = now,
            };
            db.Courses.Add(course);
        }
        foreach (var t in deck.Topics)
        {
            var topic = course.Topics.FirstOrDefault(x => x.Title == t.Title);
            if (topic is null)
            {
                topic = new Topic
                {
                    Course = course,
                    Title = t.Title,
                    Summary = t.Summary,
                    Position = course.Topics.Count + 1,
                    CreatedAt = now,
                    UpdatedAt = now,
                };
                course.Topics.Add(topic);
            }
            var known = topic.Cards.Select(c => c.Question).ToHashSet();
            foreach (var k in t.Cards.Where(k => !known.Contains(k.Q)))
                topic.Cards.Add(
                    ApplySrs(
                        new Card
                        {
                            Topic = topic,
                            Question = k.Q,
                            Answer = k.A,
                            Hint = k.Hint,
                            Difficulty = k.Difficulty,
                            Tags = k.Tags,
                            CreatedAt = now,
                            UpdatedAt = now,
                        },
                        k.Srs,
                        now
                    )
                );
        }
        await CourseCodes.SaveNewAsync(db);
    }

    /// <summary>Named review-state presets, relative to seeding time, so the review queue has
    /// data.</summary>
    private static Card ApplySrs(Card card, string preset, DateTime now)
    {
        (
            CardState state,
            int reps,
            int lapses,
            int interval,
            double ease,
            TimeSpan? due,
            TimeSpan? last
        ) = preset switch
        {
            "new" => (CardState.New, 0, 0, 0, 2.5, (TimeSpan?)null, (TimeSpan?)null),
            "due-review" => (
                CardState.Review,
                2,
                0,
                3,
                2.5,
                TimeSpan.FromDays(-1),
                TimeSpan.FromDays(-4)
            ),
            "due-learning" => (
                CardState.Learning,
                1,
                0,
                0,
                2.5,
                TimeSpan.FromHours(-6),
                TimeSpan.FromHours(-8)
            ),
            "later" => (
                CardState.Review,
                4,
                0,
                10,
                2.5,
                TimeSpan.FromDays(5),
                TimeSpan.FromDays(-5)
            ),
            "relearning" => (
                CardState.Relearning,
                3,
                1,
                0,
                2.3,
                TimeSpan.FromHours(-2),
                TimeSpan.FromHours(-3)
            ),
            "mastered" => (
                CardState.Review,
                7,
                0,
                45,
                2.8,
                TimeSpan.FromDays(30),
                TimeSpan.FromDays(-15)
            ),
            _ => throw new InvalidOperationException($"Unknown seed review state '{preset}'."),
        };
        card.State = state;
        card.Reps = reps;
        card.Lapses = lapses;
        card.IntervalDays = interval;
        card.Ease = ease;
        card.DueAt = due is null ? null : now + due.Value;
        card.LastReviewedAt = last is null ? null : now + last.Value;
        return card;
    }
}
