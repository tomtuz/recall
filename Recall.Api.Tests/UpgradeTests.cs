using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Recall.Api.Auth;
using Recall.Api.Study;
using Xunit;

namespace Recall.Api.Tests;

/// <summary>A database of the first published version (its last migration is RefreshTokenFamily) meets today's server.</summary>
public class UpgradeTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private const string FirstVersion = "20260917110428_RefreshTokenFamily";
    private static readonly string[] Tables = ["Users", "Courses", "Topics", "Cards"];

    [Fact]
    public async Task First_version_starts_and_keeps_every_row()
    {
        var connection = await postgres.CreateDatabaseAsync();
        var columns = new Dictionary<string, string[]>();
        await using (var db = PostgresCluster.Open(connection))
        {
            await db.GetService<IMigrator>().MigrateAsync(FirstVersion);
            var password = new PasswordHasher().Hash("Old-password-1");
            // Plain SQL with the columns of that version; the two courses share a code, which was allowed.
            await db.Database.ExecuteSqlAsync(
                $"""
                INSERT INTO "Users" ("Id", "Email", "DisplayName", "Role", "PasswordHash", "CreatedAt")
                VALUES (1, 'old@example.test', 'Old', 'Contributor', {password}, now());
                INSERT INTO "Courses" ("Id", "OwnerId", "Code", "Title", "Description", "Visibility", "CreatedAt", "UpdatedAt")
                VALUES (1, 1, 'SAME', 'First', 'Text', 0, now(), now()), (2, 1, 'SAME', 'Second', '', 0, now(), now());
                INSERT INTO "Topics" ("Id", "CourseId", "Title", "Position", "Summary", "CreatedAt", "UpdatedAt")
                VALUES (1, 1, 'Topic', 1, '', now(), now());
                INSERT INTO "Cards" ("Id", "TopicId", "Question", "Answer", "Hint", "Difficulty", "Tags", "State", "Ease",
                    "IntervalDays", "Reps", "Lapses", "DueAt", "LastReviewedAt", "CreatedAt", "UpdatedAt")
                VALUES (1, 1, 'Studied', 'A', NULL, 3, 'tag', 2, 2.35, 7, 3, 1, now(), now(), now(), now()),
                       (2, 1, 'New', 'B', 'hint', 1, '', 0, 2.5, 0, 0, 0, NULL, NULL, now(), now());
                INSERT INTO "RefreshTokens" ("UserId", "TokenHash", "ExpiresAt", "CreatedAt", "FamilyId")
                VALUES (1, 'old-token', now() + interval '7 days', now(), gen_random_uuid());
                """
            );
            foreach (var table in Tables)
                columns[table] = await db.ColumnsAsync(table);
        }
        var before = await RowsAsync(connection, columns);
        Assert.Equal(6, before.Count);

        // The start of the server does the upgrade.
        await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseSetting("ConnectionStrings:Default", connection)
                .UseSetting("Jwt:Secret", Convert.ToBase64String(new byte[64]))
        );
        using var client = app.CreateClient();
        await using (var db = PostgresCluster.Open(connection))
        {
            Assert.Empty(await db.Database.GetPendingMigrationsAsync());
            Assert.False(db.Database.HasPendingModelChanges());
            var codes = await db.Courses.Select(course => course.Code).ToListAsync();
            Assert.Equal(2, codes.Distinct().Count());
            Assert.DoesNotContain("SAME", codes);
        }
        Assert.Equal(before, await RowsAsync(connection, columns));

        // The old password opens the account, and the old card can be studied on.
        using var login = await client.PostAsJsonAsync(
            "/api/v1/auth/login",
            new { email = "old@example.test", password = "Old-password-1" }
        );
        login.EnsureSuccessStatusCode();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            (await login.Content.ReadFromJsonAsync<JsonElement>())
                .GetProperty("accessToken")
                .GetString()
        );
        using var rated = await client.PostAsJsonAsync(
            "/api/v1/cards/1/review",
            new { rating = "good" }
        );
        rated.EnsureSuccessStatusCode();
        Assert.Equal(4, (await rated.Content.ReadFromJsonAsync<CardReviewDto>())!.Card.Reps);
    }

    /// <summary>Every row with the columns it had then; the upgrade gives each course a new code.</summary>
    private static async Task<List<string>> RowsAsync(
        string connection,
        Dictionary<string, string[]> columns
    )
    {
        await using var db = PostgresCluster.Open(connection);
        var rows = new List<string>();
        foreach (var (table, names) in columns)
        {
            var kept = names.Where(name => (table, name) != ("Courses", "Code"));
            rows.AddRange((await db.RowsAsync(table, [.. kept])).Select(row => table + row));
        }
        return rows;
    }
}
