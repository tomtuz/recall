using Microsoft.EntityFrameworkCore;
using Recall.Api.Cards;
using Recall.Api.Courses;
using Recall.Api.Data;

namespace Recall.Api.Tests;

/// <summary>Writes and reads a database of an older version. Plain SQL, never today's model: a column added later
/// does not exist there. The four tables have had these columns since 20261027060530_DesignIconsMedia.</summary>
internal static class OldTables
{
    public static Task<int> OldUserAsync(this RecallDbContext db, string email) =>
        IdAsync(
            db,
            $"""
            INSERT INTO "Users" ("Email", "DisplayName", "Role", "PasswordHash", "CreatedAt", "TotpEnabled")
            VALUES ({email}, 'Old', 'Contributor', 'x', now(), false) RETURNING "Id" AS "Value"
            """
        );

    public static Task<int> OldCourseAsync(
        this RecallDbContext db,
        int owner,
        string code,
        CourseVisibility visibility = CourseVisibility.Private,
        int? copiedFrom = null
    ) =>
        IdAsync(
            db,
            $"""
            INSERT INTO "Courses" ("OwnerId", "Code", "Title", "Description", "Visibility", "CopiedFromId", "CreatedAt", "UpdatedAt")
            VALUES ({owner}, {code}, 'Course', '', {(int)visibility}, {copiedFrom}, now(), now()) RETURNING "Id" AS "Value"
            """
        );

    public static Task<int> OldTopicAsync(this RecallDbContext db, int course) =>
        IdAsync(
            db,
            $"""
            INSERT INTO "Topics" ("CourseId", "Title", "Summary", "Position", "CreatedAt", "UpdatedAt")
            VALUES ({course}, 'Topic', '', 1, now(), now()) RETURNING "Id" AS "Value"
            """
        );

    /// <summary>A card nobody has studied; <see cref="OldProgressAsync"/> gives it a rating.</summary>
    public static Task<int> OldCardAsync(
        this RecallDbContext db,
        int topic,
        string question,
        string answer,
        string? hint = null
    ) =>
        IdAsync(
            db,
            $"""
            INSERT INTO "Cards" ("TopicId", "Question", "Answer", "Hint", "Difficulty", "Tags", "State", "Ease", "IntervalDays",
                                 "Reps", "Lapses", "CreatedAt", "UpdatedAt")
            VALUES ({topic}, {question}, {answer}, {hint}, 3, '', 0, 2.5, 0, 0, 0, now(), now()) RETURNING "Id" AS "Value"
            """
        );

    public static async Task OldProgressAsync(
        this RecallDbContext db,
        int card,
        int reps,
        int days
    ) =>
        Xunit.Assert.Equal(
            1,
            await db.Database.ExecuteSqlAsync(
                $"""
                UPDATE "Cards" SET "State" = {(int)
                    CardState.Review}, "Reps" = {reps}, "IntervalDays" = {days}, "Ease" = 2.35,
                    "Lapses" = 1, "LastReviewedAt" = now(), "DueAt" = now() + make_interval(days => {days}), "UpdatedAt" = now()
                WHERE "Id" = {card}
                """
            )
        );

    public static Task<string[]> ColumnsAsync(this RecallDbContext db, string table) =>
        db
            .Database.SqlQuery<string>(
                $"""
                SELECT column_name::text AS "Value" FROM information_schema.columns
                WHERE table_schema = current_schema() AND table_name = {table} ORDER BY column_name
                """
            )
            .ToArrayAsync();

    /// <summary>Every row as JSON with these columns only. One that is gone is missing here and shows as a difference.</summary>
#pragma warning disable EF1002 // the table is a name written in a test, never a value from outside
    public static Task<string[]> RowsAsync(
        this RecallDbContext db,
        string table,
        string[] columns
    ) =>
        db
            .Database.SqlQueryRaw<string>(
                $$"""
                SELECT (SELECT jsonb_object_agg(c.key, c.value) FROM jsonb_each(to_jsonb(t)) c WHERE c.key = ANY({0}))::text AS "Value"
                FROM "{{table}}" t ORDER BY t."Id"
                """,
                (object)columns
            )
            .ToArrayAsync();
#pragma warning restore EF1002

    // the enumerable, not SingleAsync: EF cannot put its own LIMIT around an INSERT
    private static async Task<int> IdAsync(RecallDbContext db, FormattableString insert) =>
        Xunit.Assert.Single(await db.Database.SqlQuery<int>(insert).ToListAsync());
}
