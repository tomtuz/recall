using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Recall.Api.Auth;
using Recall.Api.Courses;
using Xunit;

namespace Recall.Api.Tests;

/// <summary>Course codes against a real PostgreSQL: made by the server, unique, never set by a client.</summary>
public class CourseCodeTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private const string CodePattern = "^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$";

    [Fact]
    public async Task Api_makes_the_code_and_ignores_one_that_is_sent()
    {
        var connection = await postgres.CreateDatabaseAsync();
        await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseSetting("ConnectionStrings:Default", connection)
                .UseSetting("Jwt:Secret", Convert.ToBase64String(new byte[64]))
                .UseSetting("Seed:StudyDeck", "true")
        );
        var author = await SignInAsync(app, "author@recall.local", "Author123!");

        // Seeded courses, the study deck included, have codes of the same kind.
        await using (var db = PostgresCluster.Open(connection))
        {
            var codes = await db.Courses.Select(c => c.Code).ToListAsync();
            Assert.True(codes.Count > 1);
            Assert.All(codes, code => Assert.Matches(CodePattern, code));
            Assert.Equal(codes.Count, codes.Distinct().Count());
        }

        // Same title twice: two different codes.
        var first = await SendAsync(
            author,
            HttpMethod.Post,
            "courses",
            new { title = "Same title", visibility = "Public" }
        );
        var second = await SendAsync(
            author,
            HttpMethod.Post,
            "courses",
            new { title = "Same title" }
        );
        Assert.Matches(CodePattern, Code(first));
        Assert.NotEqual(Code(first), Code(second));

        // A code sent on create or update changes nothing, whatever its type.
        foreach (var sent in new object?[] { "MINE", Code(first), "", 5, null })
        {
            var created = await SendAsync(
                author,
                HttpMethod.Post,
                "courses",
                new { code = sent, title = "Own code" }
            );
            Assert.Matches(CodePattern, Code(created));
            Assert.NotEqual(Code(first), Code(created));
            var updated = await SendAsync(
                author,
                HttpMethod.Patch,
                $"courses/{Id(second)}",
                new { code = sent, title = "Renamed" }
            );
            Assert.Equal(Code(second), Code(updated));
            Assert.Equal("Renamed", updated.GetProperty("title").GetString());
        }
        // Only the code is forgiven: other unknown properties are still refused.
        using var unknown = await author.PostAsJsonAsync(
            "/api/v1/courses",
            new { title = "X", ownerId = 1 }
        );
        Assert.Equal(HttpStatusCode.BadRequest, unknown.StatusCode);

        // A copy gets its own code.
        var learner = await SignInAsync(app, "learner@recall.local", "Learner123!");
        var copy = await SendAsync(learner, HttpMethod.Post, $"courses/{Id(first)}/copy", null);
        Assert.Matches(CodePattern, Code(copy));
        Assert.NotEqual(Code(first), Code(copy));
        using var again = await learner.PostAsync($"/api/v1/courses/{Id(first)}/copy", null);
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
    }

    [Fact]
    public async Task Database_refuses_a_duplicate_and_the_server_draws_again()
    {
        var connection = await postgres.CreateDatabaseAsync();
        await using var db = PostgresCluster.Open(connection);
        await db.Database.MigrateAsync();
        var owner = Owner("owner");
        db.Courses.Add(NewCourse(owner, "First"));
        await CourseCodes.SaveNewAsync(db, draw: () => "AAAAAAAA");

        var duplicate = NewCourse(owner, "Duplicate");
        duplicate.Code = "AAAAAAAA";
        db.Courses.Add(duplicate);
        var refused = await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
        Assert.Equal(
            CourseCodes.UniqueIndex,
            Assert.IsType<PostgresException>(refused.InnerException).ConstraintName
        );

        // The same course is saved once a free code comes up; saved courses keep theirs.
        var draws = new Queue<string>(["AAAAAAAA", "AAAAAAAA", "BBBBBBBB"]);
        await CourseCodes.SaveNewAsync(db, draw: draws.Dequeue);
        Assert.Equal(
            ["AAAAAAAA", "BBBBBBBB"],
            await db.Courses.OrderBy(c => c.Id).Select(c => c.Code).ToListAsync()
        );

        // It gives up after a few tries.
        db.Courses.Add(NewCourse(owner, "Never"));
        var tries = 0;
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            CourseCodes.SaveNewAsync(
                db,
                draw: () =>
                {
                    tries++;
                    return "AAAAAAAA";
                }
            )
        );
        Assert.Equal(5, tries);
    }

    [Fact]
    public async Task Migration_makes_equal_codes_unique_and_keeps_every_row()
    {
        var connection = await postgres.CreateDatabaseAsync();
        var columns = new Dictionary<string, string[]>
        {
            ["Users"] = [],
            ["Courses"] = [],
            ["Topics"] = [],
            ["Cards"] = [],
        };
        await using (var db = PostgresCluster.Open(connection))
        {
            await db.GetService<IMigrator>().MigrateAsync("20261027060530_DesignIconsMedia");
            var (one, two) = (
                await db.OldUserAsync("one@example.test"),
                await db.OldUserAsync("two@example.test")
            );
            var original = await db.OldCourseAsync(one, "SAME");
            var card = await db.OldCardAsync(await db.OldTopicAsync(original), "Q", "A");
            await db.OldProgressAsync(card, reps: 3, days: 7);
            await db.OldCourseAsync(two, "SAME");
            await db.OldCourseAsync(two, "SAME");
            await db.OldCourseAsync(two, "SAME", copiedFrom: original);
            foreach (var table in columns.Keys.ToArray())
                columns[table] = await db.ColumnsAsync(table);
        }

        var before = await RowsAsync(connection, columns);
        await using (var db = PostgresCluster.Open(connection))
        {
            await db.Database.MigrateAsync();
            var codes = await db.Courses.Select(c => c.Code).ToListAsync();
            Assert.Equal(4, codes.Distinct().Count());
            Assert.All(codes, code => Assert.Matches(CodePattern, code));
        }
        Assert.Equal(before, await RowsAsync(connection, columns));
    }

    /// <summary>Every row of the content tables with the columns it had then, without the course code.</summary>
    private static async Task<string[]> RowsAsync(
        string connection,
        Dictionary<string, string[]> columns
    )
    {
        await using var db = PostgresCluster.Open(connection);
        var rows = new List<string>();
        foreach (var (table, names) in columns)
            rows.AddRange(
                (await db.RowsAsync(table, [.. names.Where(name => name != "Code")])).Select(row =>
                    table + row
                )
            );
        Assert.Equal(8, rows.Count); // 2 users, 4 courses, 1 topic, 1 card
        return [.. rows];
    }

    private static AppUser Owner(string name) =>
        new()
        {
            Email = $"{name}@example.test",
            DisplayName = name,
            Role = "Contributor",
            PasswordHash = "x",
        };

    private static Course NewCourse(AppUser owner, string title) =>
        new() { Title = title, Owner = owner };

    private static string Code(JsonElement course) => course.GetProperty("code").GetString()!;

    private static int Id(JsonElement course) => course.GetProperty("id").GetInt32();

    private static async Task<HttpClient> SignInAsync(
        WebApplicationFactory<Program> app,
        string email,
        string password
    )
    {
        var client = app.CreateClient();
        var login = await SendAsync(client, HttpMethod.Post, "auth/login", new { email, password });
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            login.GetProperty("accessToken").GetString()
        );
        return client;
    }

    private static async Task<JsonElement> SendAsync(
        HttpClient client,
        HttpMethod method,
        string path,
        object? body
    )
    {
        using var request = new HttpRequestMessage(method, "/api/v1/" + path)
        {
            Content = body is null ? null : JsonContent.Create(body),
        };
        using var response = await client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(
            response.IsSuccessStatusCode,
            $"{method} {path}: {(int)response.StatusCode} {text}"
        );
        return JsonDocument.Parse(text).RootElement;
    }
}
