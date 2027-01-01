using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Recall.Api.Courses;
using Recall.Api.Data;
using Xunit;
using static Recall.Api.Tests.AdminChangedAtTests;

namespace Recall.Api.Tests;

/// <summary>An administrator marks a public course as promoted. Everybody who sees the course sees the mark.</summary>
public class PromotedCourseTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private static async Task<JsonElement> Change(
        HttpClient client,
        int course,
        object body,
        HttpStatusCode expected = HttpStatusCode.OK
    )
    {
        using var reply = await client.PatchAsJsonAsync($"courses/{course}", body);
        Assert.Equal(expected, reply.StatusCode);
        return await reply.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static async Task<JsonElement> InLibrary(HttpClient reader, int course) =>
        (await reader.GetFromJsonAsync<JsonElement>("library"))
            .GetProperty("courses")
            .EnumerateArray()
            .Single(c => c.GetProperty("id").GetInt32() == course);

    /// <summary>The mark as this reader gets it; the library, the list and the course agree.</summary>
    private static async Task<bool> Marked(HttpClient reader, int course)
    {
        var library = (await InLibrary(reader, course)).GetProperty("promoted").GetBoolean();
        var one = await reader.GetFromJsonAsync<JsonElement>($"courses/{course}");
        var list = (await reader.GetFromJsonAsync<JsonElement>("courses?pageSize=100"))
            .GetProperty("data")
            .EnumerateArray()
            .Single(c => c.GetProperty("id").GetInt32() == course);
        Assert.Equal(library, one.GetProperty("promoted").GetBoolean());
        Assert.Equal(library, list.GetProperty("promoted").GetBoolean());
        return library;
    }

    [Fact]
    public async Task Only_an_administrator_sets_it_and_everybody_sees_it()
    {
        await using var app = await Site(postgres);
        using var owner = await Person(app);
        using var other = await Person(app);
        using var admin = await Person(app, administrator: true);
        using var guest = Guest(app);
        var course = await Make(owner, "courses", new { title = "Mine", visibility = "Public" });
        foreach (var promoted in new[] { true, false })
        {
            // refused whole: the title stays too
            var body = new { title = "Changed", promoted };
            await Change(owner, course, body, HttpStatusCode.Forbidden);
            await Change(other, course, body, HttpStatusCode.Forbidden);
            await Change(guest, course, body, HttpStatusCode.Unauthorized);
        }
        Assert.Equal("Mine", (await InLibrary(owner, course)).GetProperty("title").GetString());
        Assert.False(await Marked(owner, course));

        var answer = await Change(admin, course, new { promoted = true });
        Assert.True(answer.GetProperty("promoted").GetBoolean());
        foreach (var reader in new[] { owner, other, admin, guest })
            Assert.True(await Marked(reader, course));

        await Change(owner, course, new { title = "Renamed" }); // the owner's own changes leave it
        Assert.True(await Marked(guest, course));
        await Change(admin, course, new { promoted = false });
        Assert.False(await Marked(guest, course));
    }

    [Fact]
    public async Task Removing_the_administrator_role_retires_the_issued_admin_token()
    {
        await using var app = await Site(postgres);
        using var owner = await Person(app);
        using var admin = await Person(app, administrator: true);
        var course = await Make(owner, "courses", new { title = "Mine", visibility = "Public" });
        await Change(admin, course, new { promoted = true });
        await Database(
            app,
            db =>
                db.Users.Where(u => u.Role == "Administrator")
                    .ExecuteUpdateAsync(set => set.SetProperty(u => u.Role, "Contributor"))
        );
        await Change(admin, course, new { promoted = false }, HttpStatusCode.Unauthorized);
        Assert.True(await Marked(owner, course));
    }

    [Fact]
    public async Task The_owner_is_told_as_of_any_other_change_by_an_administrator()
    {
        await using var app = await Site(postgres);
        using var owner = await Person(app);
        using var admin = await Person(app, administrator: true);
        var course = await Make(owner, "courses", new { title = "Mine", visibility = "Public" });
        async Task<JsonValueKind> Told() =>
            (await InLibrary(owner, course)).GetProperty("adminChangedAt").ValueKind;

        await Change(admin, course, new { promoted = false }); // as it was
        Assert.Equal(JsonValueKind.Null, await Told());
        await Change(admin, course, new { promoted = true });
        Assert.Equal(JsonValueKind.Number, await Told());
    }

    [Fact]
    public async Task A_private_course_has_none_and_making_it_private_ends_it()
    {
        await using var app = await Site(postgres);
        using var owner = await Person(app);
        using var admin = await Person(app, administrator: true);
        var course = await Make(owner, "courses", new { title = "Mine" });
        await Change(admin, course, new { promoted = true }, HttpStatusCode.BadRequest);
        await Change(admin, course, new { visibility = "Public", promoted = true });
        await Change(
            admin,
            course,
            new { visibility = "Private", promoted = true },
            HttpStatusCode.BadRequest
        );
        Assert.True(await Marked(owner, course));

        await Change(owner, course, new { visibility = "Private" });
        Assert.False(await Marked(owner, course));
        await Change(owner, course, new { visibility = "Public" });
        Assert.False(await Marked(owner, course)); // it does not come back by itself
    }

    [Fact]
    public async Task A_copy_starts_without_it_and_an_import_leaves_it()
    {
        await using var app = await Site(postgres);
        using var learner = await Person(app);
        using var admin = await Person(app, administrator: true);
        var course = await Make(admin, "courses", new { title = "Shown", visibility = "Public" });
        var topic = await Make(admin, $"courses/{course}/topics", new { title = "One" });
        await Change(admin, course, new { promoted = true });
        using var imported = await admin.PostAsJsonAsync(
            $"topics/{topic}/cards/import",
            new { cards = new[] { new { question = "Q", answer = "A" } } }
        );
        Assert.True(imported.IsSuccessStatusCode);

        var copy = await Make(learner, $"courses/{course}/copy", new { });
        Assert.False(await Marked(learner, copy));
        Assert.True(await Marked(learner, course));
    }

    [Fact]
    public async Task A_course_made_private_meanwhile_is_not_promoted()
    {
        await using var app = await Site(postgres);
        using var admin = await Person(app, administrator: true);
        var course = await Make(admin, "courses", new { title = "Shown", visibility = "Public" });
        await Database(
            app,
            async db =>
            {
                await using var held = await db.Database.BeginTransactionAsync();
                await db
                    .Courses.Where(c => c.Id == course)
                    .ExecuteUpdateAsync(s =>
                        s.SetProperty(c => c.Visibility, CourseVisibility.Private)
                    );
                // it has read the public course and waits for the row
                var late = Change(admin, course, new { promoted = true }, HttpStatusCode.Conflict);
                for (var i = 0; i < 200 && await Waiting(db) == 0; i++)
                    await Task.Delay(25);
                Assert.Equal(1, await Waiting(db));
                await held.CommitAsync();
                await late;
            }
        );
        Assert.False(await Marked(admin, course));
    }

    /// <summary>How many wait for this transaction; pg_stat_activity stays as first read in one.</summary>
    private static Task<int> Waiting(RecallDbContext db) =>
        db
            .Database.SqlQuery<int>(
                $"""
                SELECT count(*)::int AS "Value" FROM pg_locks
                WHERE NOT granted AND transactionid = pg_current_xact_id()::xid
                """
            )
            .SingleAsync();

    [Fact]
    public async Task Courses_from_before_the_column_have_none_and_the_version_before_can_still_add_one()
    {
        await using var db = new RecallDbContext(
            new DbContextOptionsBuilder<RecallDbContext>()
                .UseNpgsql(await postgres.CreateDatabaseAsync())
                .Options
        );
        await db.GetService<IMigrator>().MigrateAsync("20270101044000_PictureUsage");
        var owner = await db.OldUserAsync("old@example.test");
        await db.OldCourseAsync(owner, "OLD-1", CourseVisibility.Public);
        await db.Database.MigrateAsync();
        await db.OldCourseAsync(owner, "OLD-2");
        Assert.Equal(2, await db.Courses.CountAsync(c => !c.Promoted));
        Assert.False(db.Database.HasPendingModelChanges());
        var refused = await Assert.ThrowsAsync<PostgresException>(() =>
            db
                .Courses.Where(c => c.Code == "OLD-2")
                .ExecuteUpdateAsync(s => s.SetProperty(c => c.Promoted, true))
        );
        Assert.Equal("23514", refused.SqlState);
    }
}
