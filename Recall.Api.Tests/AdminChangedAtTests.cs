using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Recall.Api.Auth;
using Recall.Api.Data;
using Recall.Api.Pictures;
using Xunit;

namespace Recall.Api.Tests;

/// <summary>A course's owner can see that an administrator changed it, and when. Nobody else is told.</summary>
public class AdminChangedAtTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    // Generated solid blue 8x8 lossless WebP, no private assets.
    private static readonly byte[] Picture = Convert.FromBase64String(
        "UklGRhwAAABXRUJQVlA4TA8AAAAvB8ABAAcQ0f/+ByKi/wEA"
    );

    private static string Key() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));

    private Task<WebApplicationFactory<Program>> Site() => Site(postgres);

    internal static async Task<WebApplicationFactory<Program>> Site(PostgresCluster postgres)
    {
        var database = await postgres.CreateDatabaseAsync();
        return new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment("Production")
                .UseSetting("Jwt:Secret", Key())
                .UseSetting("Auth:TotpKey", Key())
                .UseSetting("ConnectionStrings:Default", database)
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting("Auth:SignUpOpen", "true")
        );
    }

    internal static HttpClient Guest(WebApplicationFactory<Program> app) =>
        app.CreateClient(new() { BaseAddress = new Uri("https://127.0.0.1/api/v1/") });

    internal static async Task<HttpClient> Person(
        WebApplicationFactory<Program> app,
        bool administrator = false
    )
    {
        var client = Guest(app);
        var (email, password) = ($"{Guid.NewGuid():N}@example.test", Guid.NewGuid().ToString());
        using var created = await client.PostAsJsonAsync(
            "auth/register",
            new RegisterRequest(email, password, "Tester")
        );
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var account = await created.Content.ReadFromJsonAsync<AuthResponse>();
        if (administrator)
        {
            await Database(
                app,
                db =>
                    db.Users.Where(u => u.Id == account!.User.Id)
                        .ExecuteUpdateAsync(user => user.SetProperty(u => u.Role, "Administrator"))
            );
            using var again = await client.PostAsJsonAsync("auth/login", new { email, password }); // the role is in the token
            Assert.Equal(HttpStatusCode.OK, again.StatusCode);
            account = await again.Content.ReadFromJsonAsync<AuthResponse>();
        }
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            account!.AccessToken
        );
        return client;
    }

    internal static async Task Database(
        WebApplicationFactory<Program> app,
        Func<RecallDbContext, Task> work
    )
    {
        using var scope = app.Services.CreateScope();
        await work(scope.ServiceProvider.GetRequiredService<RecallDbContext>());
    }

    private static Task Set(WebApplicationFactory<Program> app, int course, DateTime? at) =>
        Database(
            app,
            db =>
                db.Courses.Where(c => c.Id == course)
                    .ExecuteUpdateAsync(s => s.SetProperty(c => c.AdminChangedAt, at))
        );

    internal static async Task<int> Make(HttpClient client, string path, object body)
    {
        using var reply = await client.PostAsJsonAsync(path, body);
        Assert.Equal(HttpStatusCode.Created, reply.StatusCode);
        return (await reply.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt32();
    }

    /// <summary>What GET /library tells this reader; the field itself is always there.</summary>
    private static async Task<long?> Told(HttpClient reader, int course)
    {
        var library = await reader.GetFromJsonAsync<JsonElement>("library");
        var at = library
            .GetProperty("courses")
            .EnumerateArray()
            .Single(c => c.GetProperty("id").GetInt32() == course)
            .GetProperty("adminChangedAt");
        return at.ValueKind == JsonValueKind.Null ? null : at.GetInt64();
    }

    [Fact]
    public async Task An_edited_course_or_topic_keeps_its_place_in_the_library()
    {
        await using var app = await Site();
        using var owner = await Person(app);
        var course = await Make(owner, "courses", new { title = "First" });
        await Make(owner, "courses", new { title = "Second" });
        var topic = await Make(owner, $"courses/{course}/topics", new { title = "One" });
        await Make(owner, $"courses/{course}/topics", new { title = "Two" });
        foreach (var path in new[] { $"courses/{course}", $"topics/{topic}" })
        {
            using var reply = await owner.PatchAsJsonAsync(path, new { title = "Edited" });
            Assert.Equal(HttpStatusCode.OK, reply.StatusCode);
        }

        var library = await owner.GetFromJsonAsync<JsonElement>("library");
        foreach (var list in new[] { "courses", "topics" })
        {
            var ids = library
                .GetProperty(list)
                .EnumerateArray()
                .Select(one => one.GetProperty("id").GetInt32())
                .ToList();
            Assert.True(ids.Count >= 2);
            Assert.Equal(ids.Order(), ids);
        }
    }

    private static async Task<string> Upload(HttpClient client)
    {
        using var body = new ByteArrayContent(Picture);
        body.Headers.ContentType = new MediaTypeHeaderValue("image/webp");
        using var reply = await client.PostAsync("media", body);
        Assert.Equal(HttpStatusCode.Created, reply.StatusCode);
        return (await reply.Content.ReadFromJsonAsync<MediaDto>())!.Src;
    }

    /// <summary>Every way there is to change a course, in an order that leaves each one something to change.</summary>
    private static async Task EveryChange(HttpClient editor, int course, Func<string, Task> check)
    {
        async Task Send(string what, HttpMethod method, string path, object? body = null)
        {
            using var request = new HttpRequestMessage(method, path)
            {
                Content = body is null ? null : JsonContent.Create(body),
            };
            using var reply = await editor.SendAsync(request);
            Assert.True(reply.IsSuccessStatusCode, $"{what}: {(int)reply.StatusCode}");
            await check(what);
        }
        await Send(
            "rename the course",
            HttpMethod.Patch,
            $"courses/{course}",
            new { title = "Another name" }
        );
        await Send(
            "describe the course",
            HttpMethod.Patch,
            $"courses/{course}",
            new { description = "New words" }
        );
        await Send(
            "change its icon",
            HttpMethod.Patch,
            $"courses/{course}",
            new { icon = "globe" }
        );
        await Send(
            "make it private",
            HttpMethod.Patch,
            $"courses/{course}",
            new { visibility = "Private" }
        );
        await Send(
            "make it public",
            HttpMethod.Patch,
            $"courses/{course}",
            new { visibility = "Public" }
        );

        var topic = await Make(editor, $"courses/{course}/topics", new { title = "One" });
        await check("add a topic");
        var second = await Make(editor, $"courses/{course}/topics", new { title = "Two" });
        await check("add a second topic");
        await Send(
            "change a topic",
            HttpMethod.Patch,
            $"topics/{topic}",
            new { summary = "About it" }
        );
        await Send("place a topic", HttpMethod.Patch, $"topics/{topic}", new { position = 7 });

        var card = await Make(
            editor,
            $"topics/{topic}/cards",
            new { question = "Q", answer = "A" }
        );
        await check("add a card");
        await Send("change a card", HttpMethod.Patch, $"cards/{card}", new { answer = "B" });
        var picture = await Upload(editor);
        await Send(
            "put a picture on a card",
            HttpMethod.Patch,
            $"cards/{card}",
            new { question = $"![]({picture})" }
        );
        await Send(
            "move a card",
            HttpMethod.Patch,
            $"cards/{card}",
            new { topicId = second, fromTopicId = topic }
        );
        await Send("delete a card", HttpMethod.Delete, $"cards/{card}");
        await Send("delete a topic", HttpMethod.Delete, $"topics/{second}");
        await Send(
            "import cards",
            HttpMethod.Post,
            $"topics/{topic}/cards/import",
            new { cards = new[] { new { question = "Q", answer = "A" } } }
        );
    }

    [Fact]
    public async Task Every_change_by_an_administrator_is_dated_for_the_owner()
    {
        await using var app = await Site();
        using var owner = await Person(app);
        using var admin = await Person(app, administrator: true);
        var course = await Make(owner, "courses", new { title = "Mine", visibility = "Public" });
        Assert.Null(await Told(owner, course));

        await EveryChange(
            admin,
            course,
            async what =>
            {
                var at = await Told(owner, course);
                Assert.True(at is not null, $"{what}: the owner is not told");
                Assert.InRange(
                    DateTimeOffset.FromUnixTimeMilliseconds(at.Value),
                    DateTimeOffset.UtcNow.AddMinutes(-1),
                    DateTimeOffset.UtcNow
                );
                await Set(app, course, null);
            }
        );
    }

    [Fact]
    public async Task The_owners_own_changes_neither_set_nor_clear_the_date()
    {
        await using var app = await Site();
        using var owner = await Person(app);
        var fresh = await Make(
            owner,
            "courses",
            new { title = "Never changed", visibility = "Public" }
        );
        await EveryChange(
            owner,
            fresh,
            async what => Assert.True(await Told(owner, fresh) is null, $"{what}: set")
        );

        var dated = await Make(
            owner,
            "courses",
            new { title = "Changed before", visibility = "Public" }
        );
        var before = new DateTime(2026, 5, 4, 3, 2, 1, DateTimeKind.Utc);
        await Set(app, dated, before);
        var expected = new DateTimeOffset(before).ToUnixTimeMilliseconds();
        await EveryChange(
            owner,
            dated,
            async what => Assert.True(await Told(owner, dated) == expected, $"{what}: moved")
        );
    }

    [Fact]
    public async Task An_administrators_own_course_gets_no_date()
    {
        await using var app = await Site();
        using var admin = await Person(app, administrator: true);
        var course = await Make(
            admin,
            "courses",
            new { title = "The administrator's own", visibility = "Public" }
        );
        await EveryChange(
            admin,
            course,
            async what => Assert.True(await Told(admin, course) is null, $"{what}: set")
        );
    }

    [Fact]
    public async Task A_save_that_changes_nothing_and_a_refused_one_set_no_date()
    {
        await using var app = await Site();
        using var owner = await Person(app);
        using var admin = await Person(app, administrator: true);
        var course = await Make(
            owner,
            "courses",
            new
            {
                title = "Mine",
                description = "Words",
                visibility = "Public",
            }
        );
        var topic = await Make(
            owner,
            $"courses/{course}/topics",
            new { title = "One", summary = "S" }
        );
        var card = await Make(
            owner,
            $"topics/{topic}/cards",
            new
            {
                question = "Q",
                answer = "A",
                tags = "t",
            }
        );

        async Task Quiet(HttpMethod method, string path, object? body, HttpStatusCode status)
        {
            using var request = new HttpRequestMessage(method, path)
            {
                Content = body is null ? null : JsonContent.Create(body),
            };
            using var reply = await admin.SendAsync(request);
            Assert.Equal(status, reply.StatusCode);
            Assert.True(await Told(owner, course) is null, $"{method} {path}: set");
        }
        await Quiet(HttpMethod.Patch, $"courses/{course}", new { }, HttpStatusCode.OK);
        await Quiet(
            HttpMethod.Patch,
            $"courses/{course}",
            new
            {
                title = " Mine ",
                description = "Words",
                visibility = "Public",
                icon = "",
            },
            HttpStatusCode.OK
        );
        await Quiet(
            HttpMethod.Patch,
            $"topics/{topic}",
            new
            {
                title = "One",
                summary = "S",
                position = 1,
            },
            HttpStatusCode.OK
        );
        await Quiet(
            HttpMethod.Patch,
            $"cards/{card}",
            new
            {
                question = "Q",
                answer = "A",
                tags = "t",
                hint = "",
                difficulty = 3,
            },
            HttpStatusCode.OK
        );
        await Quiet(
            HttpMethod.Patch,
            $"cards/{card}",
            new { topicId = topic, fromTopicId = topic },
            HttpStatusCode.OK
        );
        await Quiet(
            HttpMethod.Patch,
            $"courses/{course}",
            new { title = "" },
            HttpStatusCode.BadRequest
        );
        await Quiet(
            HttpMethod.Post,
            $"topics/{topic}/cards/import",
            new { cards = new[] { new { question = "Q", answer = "" } } },
            HttpStatusCode.BadRequest
        );
        await Quiet(HttpMethod.Delete, $"topics/{topic}", null, HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Guests_and_learners_never_get_the_date_and_a_copy_starts_without_one()
    {
        await using var app = await Site();
        using var owner = await Person(app);
        using var admin = await Person(app, administrator: true);
        using var learner = await Person(app);
        using var guest = Guest(app);
        var course = await Make(owner, "courses", new { title = "Mine", visibility = "Public" });
        var topic = await Make(
            admin,
            $"courses/{course}/topics",
            new { title = "By the administrator" }
        );
        var card = await Make(admin, $"topics/{topic}/cards", new { question = "Q", answer = "A" });

        var at = await Told(owner, course);
        Assert.NotNull(at);
        Assert.Equal(at, await Told(admin, course));
        Assert.Null(await Told(learner, course));
        Assert.Null(await Told(guest, course));

        // every other answer with a course in it does not know the field at all
        string[] answers =
        [
            "courses",
            $"courses/{course}",
            $"courses/{course}/overview",
            $"courses/{course}/topics",
            $"topics/{topic}",
            $"topics/{topic}/cards",
            $"courses/{course}/topics/{topic}/cards",
            $"cards/{card}",
        ];
        foreach (var reader in new[] { guest, learner, owner, admin })
        foreach (var path in answers)
            Assert.DoesNotContain(
                "adminChangedAt",
                await reader.GetStringAsync(path),
                StringComparison.OrdinalIgnoreCase
            );

        using var copied = await learner.PostAsync($"courses/{course}/copy", null);
        Assert.Equal(HttpStatusCode.Created, copied.StatusCode);
        var copy = (await copied.Content.ReadFromJsonAsync<JsonElement>())
            .GetProperty("id")
            .GetInt32();
        Assert.Null(await Told(learner, copy));
        await Database(
            app,
            async db =>
                Assert.Null((await db.Courses.SingleAsync(c => c.Id == copy)).AdminChangedAt)
        );
    }

    [Fact]
    public async Task A_course_from_before_the_column_stays_without_a_date()
    {
        await using var db = new RecallDbContext(
            new DbContextOptionsBuilder<RecallDbContext>()
                .UseNpgsql(await postgres.CreateDatabaseAsync())
                .Options
        );
        await db.GetService<IMigrator>().MigrateAsync("20261231214500_ShareDiagnostics");
        var course = await db.OldCourseAsync(await db.OldUserAsync("old@example.test"), "OLD-1");
        await db.Database.MigrateAsync();
        Assert.Null((await db.Courses.SingleAsync(c => c.Id == course)).AdminChangedAt);
        Assert.False(db.Database.HasPendingModelChanges());
    }
}
