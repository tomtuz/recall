using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Recall.Api.Auth;
using Recall.Api.Cards;
using Recall.Api.Data;
using Recall.Api.Study;
using Xunit;

namespace Recall.Api.Tests;

public class LibraryAuthorTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private static string Key() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));

    private static async Task<(HttpClient Client, int Id)> Author(
        WebApplicationFactory<Program> app,
        string email,
        string name
    )
    {
        var client = app.CreateClient(new() { BaseAddress = new Uri("https://127.0.0.1/api/v1/") });
        using var created = await client.PostAsJsonAsync(
            "auth/register",
            new RegisterRequest(email, Guid.NewGuid().ToString(), name)
        );
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var account = await created.Content.ReadFromJsonAsync<AuthResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            account!.AccessToken
        );
        using var course = await client.PostAsJsonAsync(
            "courses",
            new { title = "A course", visibility = "Public" }
        );
        Assert.Equal(HttpStatusCode.Created, course.StatusCode);
        return (client, account.User.Id);
    }

    [Fact]
    public async Task Library_marks_the_administrator_by_role_never_by_name_and_sends_no_address()
    {
        var database = await postgres.CreateDatabaseAsync();
        await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment("Production")
                .UseSetting("Jwt:Secret", Key())
                .UseSetting("Auth:TotpKey", Key())
                .UseSetting("ConnectionStrings:Default", database)
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting("Auth:SignUpOpen", "true")
        );
        var (keeper, keeperId) = await Author(app, "keeper@example.test", "Rasa Keeper");
        var (twin, twinId) = await Author(app, "twin@example.test", "Rasa Keeper");
        using (keeper)
        using (twin)
        using (var scope = app.Services.CreateScope())
        {
            await scope
                .ServiceProvider.GetRequiredService<RecallDbContext>()
                .Users.Where(u => u.Id == keeperId)
                .ExecuteUpdateAsync(user => user.SetProperty(u => u.Role, "Administrator"));

            var sent = await twin.GetStringAsync("library");
            var marks = JsonDocument
                .Parse(sent)
                .RootElement.GetProperty("users")
                .EnumerateArray()
                .ToDictionary(
                    u => u.GetProperty("id").GetInt32(),
                    u => u.GetProperty("isAdmin").GetBoolean()
                );

            Assert.True(marks[keeperId]);
            Assert.False(marks[twinId]);
            Assert.DoesNotContain("keeper@example.test", sent);
        }
    }

    [Fact]
    public async Task Dashboard_queue_and_reads_count_in_SQL_and_skip_unused_owner_joins()
    {
        var sql = new SqlCapture();
        var database = await postgres.CreateDatabaseAsync();
        await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment("Production")
                .UseSetting("Jwt:Secret", Key())
                .UseSetting("Auth:TotpKey", Key())
                .UseSetting("ConnectionStrings:Default", database)
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting("Auth:SignUpOpen", "true")
                .UseSetting("Seed:StudyDeck", "false")
                .UseSetting(
                    "Logging:LogLevel:Microsoft.EntityFrameworkCore.Database.Command",
                    "Information"
                )
                .ConfigureLogging(logging => logging.AddProvider(sql))
        );
        var (owner, _) = await Author(app, "dash@example.test", "Dash Owner");
        var (other, _) = await Author(app, "other@example.test", "Other Owner");
        using (owner)
        using (other)
        {
            using var second = await owner.PostAsJsonAsync(
                "courses",
                new { title = "Active course", visibility = "Public" }
            );
            var activeCourse = (await second.Content.ReadFromJsonAsync<JsonElement>())
                .GetProperty("id")
                .GetInt32();
            using var madeTopic = await owner.PostAsJsonAsync(
                $"courses/{activeCourse}/topics",
                new { title = "Topic 1" }
            );
            var topicId = (await madeTopic.Content.ReadFromJsonAsync<JsonElement>())
                .GetProperty("id")
                .GetInt32();
            var cardIds = new List<int>();
            for (var i = 0; i < 4; i++)
            {
                using var made = await owner.PostAsJsonAsync(
                    $"topics/{topicId}/cards",
                    new { question = $"Q{i}", answer = $"A{i}" }
                );
                cardIds.Add(
                    (await made.Content.ReadFromJsonAsync<JsonElement>())
                        .GetProperty("id")
                        .GetInt32()
                );
            }
            var now = DateTime.UtcNow;
            using (var scope = app.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<RecallDbContext>();
                var cards = await db
                    .Cards.Where(c => cardIds.Contains(c.Id))
                    .OrderBy(c => c.Id)
                    .ToListAsync();
                // cards[0] stays New (DueAt == null)
                cards[1].State = CardState.Learning;
                cards[1].DueAt = now.AddHours(-2);
                cards[2].State = CardState.Relearning;
                cards[2].DueAt = now.AddHours(4);
                cards[3].State = CardState.Review;
                cards[3].DueAt = now.AddHours(-1);
                await db.SaveChangesAsync();
            }

            sql.Clear();
            var dash = await owner.GetFromJsonAsync<DashboardDto>("me/dashboard");
            var dashQueries = sql.Snapshot();
            Assert.NotNull(dash);
            Assert.Equal(2, dash.DueToday);
            Assert.Equal(1, dash.NewCount);
            Assert.Equal(2, dash.LearningCount);
            Assert.Equal(1, dash.ReviewCount);
            Assert.Equal(2, dash.CourseCount);
            Assert.Equal(1, dash.StateBreakdown["New"]);
            Assert.Equal(1, dash.StateBreakdown["Learning"]);
            Assert.Equal(1, dash.StateBreakdown["Relearning"]);
            Assert.Equal(1, dash.StateBreakdown["Review"]);
            Assert.Equal(activeCourse, dash.Courses[0].Id);
            Assert.Equal(4, dash.Courses[0].CardCount);
            Assert.Equal(2, dash.Courses[0].DueCount);
            Assert.Equal(0, dash.Courses[1].CardCount);
            Assert.Contains(
                dashQueries,
                q => q.Contains("GROUP BY", StringComparison.OrdinalIgnoreCase)
            );
            Assert.DoesNotContain(
                dashQueries,
                q => q.Contains("\"Question\"", StringComparison.Ordinal)
            );

            sql.Clear();
            var queue = await owner.GetFromJsonAsync<ReviewQueueDto>("review/queue");
            var queueQueries = sql.Snapshot();
            Assert.NotNull(queue);
            Assert.Equal(3, queue.Count);
            Assert.Equal([cardIds[0], cardIds[1], cardIds[3]], queue.Data.Select(x => x.Card.Id));
            // Single joined query on Cards (no separate Courses/Topics ID round-trips).
            var nonSessionQueries = queueQueries
                .Where(q => !q.Contains("\"RefreshTokens\"", StringComparison.Ordinal))
                .ToList();
            Assert.Single(nonSessionQueries);
            Assert.Contains("\"Cards\"", nonSessionQueries[0]);

            foreach (
                var path in new[]
                {
                    $"courses/{activeCourse}/topics",
                    $"topics/{topicId}",
                    $"cards/{cardIds[0]}",
                    $"courses/{activeCourse}/topics/{topicId}/cards",
                }
            )
            {
                sql.Clear();
                using var res = await owner.GetAsync(path);
                Assert.Equal(HttpStatusCode.OK, res.StatusCode);
                Assert.DoesNotContain(
                    sql.Snapshot(),
                    q => q.Contains("JOIN \"Users\"", StringComparison.OrdinalIgnoreCase)
                );
            }

            sql.Clear();
            using var libRes = await owner.GetAsync("library");
            Assert.Equal(HttpStatusCode.OK, libRes.StatusCode);
            Assert.DoesNotContain(
                sql.Snapshot(),
                q =>
                    q.Contains("FROM \"Courses\"", StringComparison.OrdinalIgnoreCase)
                    && q.Contains("JOIN \"Users\"", StringComparison.OrdinalIgnoreCase)
            );
        }
    }

    [Fact]
    public async Task Blank_hints_normalize_to_null_noop_patches_keep_updatedAt_and_overview_breaks_position_ties()
    {
        var sql = new SqlCapture();
        var database = await postgres.CreateDatabaseAsync();
        await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment("Production")
                .UseSetting("Jwt:Secret", Key())
                .UseSetting("Auth:TotpKey", Key())
                .UseSetting("ConnectionStrings:Default", database)
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting("Auth:SignUpOpen", "true")
                .UseSetting("Seed:StudyDeck", "false")
                .UseSetting(
                    "Logging:LogLevel:Microsoft.EntityFrameworkCore.Database.Command",
                    "Information"
                )
                .ConfigureLogging(logging => logging.AddProvider(sql))
        );
        var (owner, _) = await Author(app, "small@example.test", "Small Owner");
        using (owner)
        {
            using var courseRes = await owner.PostAsJsonAsync(
                "courses",
                new
                {
                    title = "Course",
                    description = "Desc",
                    visibility = "Public",
                }
            );
            var courseId = (await courseRes.Content.ReadFromJsonAsync<JsonElement>())
                .GetProperty("id")
                .GetInt32();
            var topicIds = new List<int>();
            for (var i = 0; i < 3; i++)
            {
                using var tRes = await owner.PostAsJsonAsync(
                    $"courses/{courseId}/topics",
                    new
                    {
                        title = $"T{i}",
                        summary = "S",
                        position = 1,
                    }
                );
                topicIds.Add(
                    (await tRes.Content.ReadFromJsonAsync<JsonElement>())
                        .GetProperty("id")
                        .GetInt32()
                );
            }

            // S9: blank hint on create and import normalizes to null.
            using var createdCard = await owner.PostAsJsonAsync(
                $"topics/{topicIds[0]}/cards",
                new
                {
                    question = "Q1",
                    answer = "A1",
                    hint = "   ",
                }
            );
            Assert.Equal(HttpStatusCode.Created, createdCard.StatusCode);
            var cardJson = await createdCard.Content.ReadFromJsonAsync<JsonElement>();
            var cardId = cardJson.GetProperty("id").GetInt32();
            Assert.Equal(JsonValueKind.Null, cardJson.GetProperty("hint").ValueKind);

            using var imported = await owner.PostAsJsonAsync(
                $"topics/{topicIds[0]}/cards/import",
                new
                {
                    cards = new[]
                    {
                        new
                        {
                            question = "Q2",
                            answer = "A2",
                            hint = "",
                        },
                    },
                }
            );
            Assert.Equal(HttpStatusCode.Created, imported.StatusCode);
            var impJson = await imported.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal(
                JsonValueKind.Null,
                impJson.GetProperty("cards")[0].GetProperty("hint").ValueKind
            );

            // S26: no-op PATCH keeps UpdatedAt unchanged; real PATCH (and real card move) updates it.
            var past = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
            using (var scope = app.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<RecallDbContext>();
                await db
                    .Courses.Where(c => c.Id == courseId)
                    .ExecuteUpdateAsync(s => s.SetProperty(c => c.UpdatedAt, past));
                await db
                    .Topics.Where(t => t.Id == topicIds[0])
                    .ExecuteUpdateAsync(s => s.SetProperty(t => t.UpdatedAt, past));
                await db
                    .Cards.Where(c => c.Id == cardId)
                    .ExecuteUpdateAsync(s => s.SetProperty(c => c.UpdatedAt, past));
            }

            static async Task<DateTime> PatchUpdatedAt(HttpClient http, string path, object body)
            {
                using var req = new HttpRequestMessage(HttpMethod.Patch, path)
                {
                    Content = JsonContent.Create(body),
                };
                using var res = await http.SendAsync(req);
                Assert.Equal(HttpStatusCode.OK, res.StatusCode);
                return (await res.Content.ReadFromJsonAsync<JsonElement>())
                    .GetProperty("updatedAt")
                    .GetDateTime();
            }

            Assert.Equal(past, await PatchUpdatedAt(owner, $"courses/{courseId}", new { }));
            Assert.Equal(
                past,
                await PatchUpdatedAt(
                    owner,
                    $"courses/{courseId}",
                    new
                    {
                        title = " Course ",
                        description = "Desc",
                        visibility = "Public",
                    }
                )
            );
            Assert.Equal(
                past,
                await PatchUpdatedAt(
                    owner,
                    $"topics/{topicIds[0]}",
                    new
                    {
                        title = "T0",
                        summary = "S",
                        position = 1,
                    }
                )
            );
            Assert.Equal(
                past,
                await PatchUpdatedAt(
                    owner,
                    $"cards/{cardId}",
                    new
                    {
                        question = "Q1",
                        answer = "A1",
                        hint = "",
                        difficulty = 3,
                        topicId = topicIds[0],
                        fromTopicId = topicIds[0],
                    }
                )
            );

            Assert.True(
                await PatchUpdatedAt(owner, $"courses/{courseId}", new { title = "Changed" }) > past
            );
            Assert.True(
                await PatchUpdatedAt(
                    owner,
                    $"topics/{topicIds[0]}",
                    new { summary = "Moved tuple" }
                ) > past
            );
            Assert.True(
                await PatchUpdatedAt(
                    owner,
                    $"cards/{cardId}",
                    new { topicId = topicIds[1], fromTopicId = topicIds[0] }
                ) > past
            );

            // O-sm7: overview orders equal-position topics deterministically by Id even after updating t0.
            sql.Clear();
            var overview = await owner.GetFromJsonAsync<CourseOverviewDto>(
                $"courses/{courseId}/overview"
            );
            Assert.NotNull(overview);
            Assert.Equal(topicIds, overview.Topics.Select(t => t.Id).ToList());
            Assert.Contains(
                sql.Snapshot(),
                q =>
                    q.Contains("FROM \"Topics\"", StringComparison.OrdinalIgnoreCase)
                    && q.Contains("\"Position\", t.\"Id\"", StringComparison.OrdinalIgnoreCase)
            );
        }
    }

    private sealed class SqlCapture : ILoggerProvider
    {
        private readonly ConcurrentQueue<string> queries = new();

        public void Clear()
        {
            while (queries.TryDequeue(out _)) { }
        }

        public List<string> Snapshot() => [.. queries];

        public ILogger CreateLogger(string categoryName) =>
            categoryName == "Microsoft.EntityFrameworkCore.Database.Command"
                ? new Sink(queries)
                : NullLogger.Instance;

        public void Dispose() { }

        private sealed class Sink(ConcurrentQueue<string> queries) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state)
                where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(
                LogLevel logLevel,
                EventId eventId,
                TState state,
                Exception? exception,
                Func<TState, Exception?, string> formatter
            ) => queries.Enqueue(formatter(state, exception));
        }

        private sealed class NullLogger : ILogger
        {
            public static readonly NullLogger Instance = new();

            public IDisposable? BeginScope<TState>(TState state)
                where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => false;

            public void Log<TState>(
                LogLevel logLevel,
                EventId eventId,
                TState state,
                Exception? exception,
                Func<TState, Exception?, string> formatter
            ) { }
        }
    }
}
