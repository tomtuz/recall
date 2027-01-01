using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Recall.Api.Auth;
using Recall.Api.Cards;
using Recall.Api.Courses;
using Recall.Api.Study;
using Recall.Api.Topics;
using Xunit;

namespace Recall.Api.Tests;

public class ReviewOperationTests(PostgresCluster postgres)
    : IClassFixture<PostgresCluster>,
        IAsyncLifetime
{
    private string connection = null!;
    private WebApplicationFactory<Program> app = null!;
    private HttpClient owner = null!;
    private int card;

    public async Task InitializeAsync()
    {
        connection = await postgres.CreateDatabaseAsync();
        app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseSetting("ConnectionStrings:Default", connection)
                .UseSetting(
                    "Jwt:Secret",
                    Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
                )
                .UseSetting("Auth:SignUpOpen", "true")
                .UseSetting("Seed:StudyDeck", "false")
        );
        (owner, card) = await Learner();
    }

    public async Task DisposeAsync() => await app.DisposeAsync();

    private async Task<(HttpClient Client, int Card)> Learner()
    {
        var client = app.CreateClient();
        using var joined = await client.PostAsJsonAsync(
            "/api/v1/auth/register",
            new RegisterRequest(
                $"{Guid.NewGuid():N}@example.test",
                Guid.NewGuid().ToString(),
                "Test Reader"
            )
        );
        joined.EnsureSuccessStatusCode();
        var auth = await joined.Content.ReadFromJsonAsync<JsonElement>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            auth.GetProperty("accessToken").GetString()
        );
        await using var db = PostgresCluster.Open(connection);
        var item = new Card { Question = "Question", Answer = "Answer" };
        db.Courses.Add(
            new Course
            {
                OwnerId = auth.GetProperty("user").GetProperty("id").GetInt32(),
                Title = "Practice",
                Code = Guid.NewGuid().ToString("N")[..8],
                Topics = [new Topic { Title = "One", Cards = [item] }],
            }
        );
        await db.SaveChangesAsync();
        return (client, item.Id);
    }

    private static async Task<string> Rate(
        HttpClient client,
        int id,
        string? key,
        string rating = "good",
        HttpStatusCode expected = HttpStatusCode.OK
    )
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/cards/{id}/review")
        {
            Content = JsonContent.Create(new { rating }),
        };
        if (key != null)
            request.Headers.Add("Idempotency-Key", key);
        using var response = await client.SendAsync(request);
        Assert.Equal(expected, response.StatusCode);
        return await response.Content.ReadAsStringAsync();
    }

    private async Task<int> Reps(int id)
    {
        await using var db = PostgresCluster.Open(connection);
        return await db.Cards.Where(c => c.Id == id).Select(c => c.Reps).SingleAsync();
    }

    [Fact]
    public async Task Lost_reply_retries_the_same_rating()
    {
        var key = Guid.NewGuid().ToString();
        // The first HTTP response is discarded. The database already has the commit.
        _ = await Rate(owner, card, key);
        Assert.Equal(1, await Reps(card));
        var retry = await Rate(owner, card, key);
        Assert.Equal(1, await Reps(card));
        Assert.Equal(
            1,
            JsonSerializer.Deserialize<CardReviewDto>(retry, JsonSerializerOptions.Web)!.Card.Reps
        );
    }

    [Fact]
    public async Task Two_tabs_send_one_kept_rating_together()
    {
        var key = Guid.NewGuid().ToString();
        using var otherTab = app.CreateClient();
        otherTab.DefaultRequestHeaders.Authorization = owner.DefaultRequestHeaders.Authorization;
        var replies = await Together(
            card,
            card,
            () => Rate(owner, card, key),
            () => Rate(otherTab, card, key)
        );
        Assert.Equal(1, await Reps(card));
        Assert.Equal(replies[0], replies[1]);
        await using var db = PostgresCluster.Open(connection);
        Assert.Equal(Guid.Parse(key), (await db.ReviewReceipts.SingleAsync()).OperationId);
    }

    [Fact]
    public async Task Late_retry_reports_the_first_decision_but_the_second_devices_progress()
    {
        var first = Guid.NewGuid().ToString();
        var lost = Read(await Rate(owner, card, first));
        using var deviceB = app.CreateClient();
        deviceB.DefaultRequestHeaders.Authorization = owner.DefaultRequestHeaders.Authorization;
        var latest = Read(await Rate(deviceB, card, Guid.NewGuid().ToString(), "again"));
        var replay = Read(await Rate(owner, card, first));
        SameAnswer.Check(latest.Card, replay.Card);
        Assert.Equal(lost, replay with { Card = lost.Card });
        Assert.Equal(2, replay.Card.Reps);
        Assert.Equal(1, replay.Card.Lapses);
        Assert.Equal(0, replay.Card.IntervalDays);
        Assert.Equal(1, replay.IntervalDays);
        Assert.Equal("good", replay.AppliedRating);
        Assert.Equal(lost.Card.LastReviewedAt, replay.ReviewedAt);
        Assert.Equal(lost.Card.DueAt, replay.NextDueAt);
        Assert.NotEqual(replay.NextDueAt, replay.Card.DueAt);
        await using var db = PostgresCluster.Open(connection);
        var current = await db.Cards.AsNoTracking().SingleAsync(c => c.Id == card);
        Assert.Equal(2, current.Reps);
        Assert.Equal(1, current.Lapses);
        await Rate(owner, card, first, "easy", HttpStatusCode.Conflict);
        var after = await db.Cards.AsNoTracking().SingleAsync(c => c.Id == card);
        Assert.Equal(JsonSerializer.Serialize(current), JsonSerializer.Serialize(after));
        Assert.Equal(2, await db.ReviewReceipts.CountAsync());
    }

    private static CardReviewDto Read(string body) =>
        JsonSerializer.Deserialize<CardReviewDto>(body, JsonSerializerOptions.Web)!;

    [Fact]
    public async Task Retry_after_an_edit_returns_only_the_current_text_and_counts_once()
    {
        var key = Guid.NewGuid().ToString();
        var lost = Read(await Rate(owner, card, key));
        using var edit = await owner.PatchAsJsonAsync(
            $"/api/v1/cards/{card}",
            new { question = "Corrected question", answer = "Corrected answer" }
        );
        edit.EnsureSuccessStatusCode();
        var replay = Read(await Rate(owner, card, key));
        Assert.Equal("Corrected question", replay.Card.Question);
        Assert.Equal("Corrected answer", replay.Card.Answer);
        Assert.Equal(lost, replay with { Card = lost.Card });
        Assert.Equal(1, await Reps(card));
        await using var db = PostgresCluster.Open(connection);
        var columns = await db
            .Database.SqlQueryRaw<string>(
                """
                SELECT column_name::text AS "Value" FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'ReviewReceipts' ORDER BY column_name
                """
            )
            .ToListAsync();
        Assert.Equal(
            [
                "AppliedRating",
                "CardId",
                "IntervalDays",
                "NextDueAt",
                "OperationId",
                "ReviewedAt",
                "UserId",
            ],
            columns
        );
    }

    [Fact]
    public async Task Two_learners_can_use_the_same_id_only_for_their_own_cards()
    {
        var (other, second) = await Learner();
        var key = Guid.NewGuid().ToString();
        var first = await Rate(owner, card, key);
        await Rate(other, card, key, expected: HttpStatusCode.NotFound);
        var answer = await Rate(other, second, key, "again");
        Assert.Equal(
            second,
            JsonSerializer.Deserialize<CardReviewDto>(answer, JsonSerializerOptions.Web)!.Card.Id
        );
        Assert.Equal(first, await Rate(owner, card, key));
        Assert.Equal(answer, await Rate(other, second, key, "again"));
        Assert.Equal(1, await Reps(card));
        Assert.Equal(1, await Reps(second));
        await using var db = PostgresCluster.Open(connection);
        Assert.Equal(2, await db.ReviewReceipts.Select(r => r.UserId).Distinct().CountAsync());
        await db.Cards.Where(c => c.Id == card).ExecuteDeleteAsync();
        await Rate(owner, card, key, expected: HttpStatusCode.NotFound);
        Assert.Equal(second, (await db.ReviewReceipts.SingleAsync()).CardId);
    }

    [Fact]
    public async Task One_key_cannot_commit_on_different_cards_even_in_a_race()
    {
        await using var db = PostgresCluster.Open(connection);
        var next = new Card
        {
            TopicId = (await db.Cards.FindAsync(card))!.TopicId,
            Question = "Two",
            Answer = "A",
        };
        db.Cards.Add(next);
        await db.SaveChangesAsync();
        var key = Guid.NewGuid().ToString();
        async Task<HttpStatusCode> Send(int id)
        {
            using var request = new HttpRequestMessage(
                HttpMethod.Post,
                $"/api/v1/cards/{id}/review"
            )
            {
                Content = JsonContent.Create(new { rating = "good" }),
            };
            request.Headers.Add("Idempotency-Key", key);
            using var response = await owner.SendAsync(request);
            return response.StatusCode;
        }
        var statuses = await Together(card, next.Id, () => Send(card), () => Send(next.Id));
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.Conflict], statuses.Order().ToArray());
        var winner = (await db.ReviewReceipts.SingleAsync()).CardId;
        var loser = winner == card ? next.Id : card;
        await Rate(owner, loser, key, expected: HttpStatusCode.Conflict);
        Assert.Equal(1, await Reps(winner));
        Assert.Equal(0, await Reps(loser));
    }

    [Fact]
    public async Task Old_clients_still_rate_each_time_and_invalid_requests_leave_no_receipt()
    {
        await Rate(owner, card, null);
        await Rate(owner, card, null);
        await Rate(owner, card, "bad", expected: HttpStatusCode.BadRequest);
        await Rate(owner, card, Guid.Empty.ToString(), expected: HttpStatusCode.BadRequest);
        var key = Guid.NewGuid().ToString();
        await Rate(owner, card, key, "invalid", HttpStatusCode.BadRequest);
        Assert.Equal(2, await Reps(card));
        await using var db = PostgresCluster.Open(connection);
        Assert.Empty(await db.ReviewReceipts.ToListAsync());
        await Rate(owner, card, key);
        Assert.Equal(3, await Reps(card));
    }

    [Fact]
    public async Task Receipt_and_schedule_roll_back_together_on_database_failure()
    {
        await using var db = PostgresCluster.Open(connection);
        var key = Guid.NewGuid().ToString();
        await db.Database.ExecuteSqlRawAsync(
            """ALTER TABLE "ReviewReceipts" ADD CONSTRAINT stop_test CHECK (false)"""
        );
        await Rate(owner, card, key, expected: HttpStatusCode.InternalServerError);
        Assert.Equal(0, await Reps(card));
        Assert.Empty(await db.ReviewReceipts.ToListAsync());
        await db.Database.ExecuteSqlRawAsync(
            """ALTER TABLE "ReviewReceipts" DROP CONSTRAINT stop_test"""
        );
        await Rate(owner, card, key);
        Assert.Equal(1, await Reps(card));
    }

    [Fact]
    public async Task Upgrade_and_down_preserve_existing_cards_and_progress()
    {
        const string previous = "20261231120000_PictureGrants";
        await using var db = PostgresCluster.Open(connection);
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(previous);
        await db.OldProgressAsync(card, reps: 1, days: 1);
        var columns = await db.ColumnsAsync("Cards");
        Task<string[]> Snapshot() => db.RowsAsync("Cards", columns);
        var original = await Snapshot();
        Assert.Equal(1, await Reps(card));
        await db.Database.MigrateAsync();
        Assert.False(db.Database.HasPendingModelChanges());
        Assert.Equal(original, await Snapshot());
        Assert.Empty(await db.ReviewReceipts.ToListAsync());
        await Rate(owner, card, Guid.NewGuid().ToString());
        var updated = await Snapshot();
        Assert.NotEqual(original, updated);
        await migrator.MigrateAsync(previous);
        Assert.Equal(updated, await Snapshot());
        await db.Database.MigrateAsync();
        Assert.Equal(updated, await Snapshot());
    }

    // Both HTTP requests must be waiting inside PostgreSQL before we release the card rows.
    private async Task<T[]> Together<T>(int a, int b, Func<Task<T>> first, Func<Task<T>> second)
    {
        await using var blocker = new NpgsqlConnection(connection);
        await blocker.OpenAsync();
        await using var tx = await blocker.BeginTransactionAsync();
        await using var hold = new NpgsqlCommand(
            """SELECT 1 FROM "Cards" WHERE "Id" IN ($1, $2) FOR UPDATE""",
            blocker,
            tx
        );
        hold.Parameters.AddWithValue(a);
        hold.Parameters.AddWithValue(b);
        await hold.ExecuteNonQueryAsync();
        var pending = Task.WhenAll(first(), second());
        await using var watch = new NpgsqlConnection(connection);
        await watch.OpenAsync();
        await using var waiting = new NpgsqlCommand(
            """
            SELECT count(*) FROM pg_stat_activity WHERE datname=current_database()
              AND wait_event_type='Lock' AND query LIKE '%"Cards"%FOR UPDATE%'
            """,
            watch
        );
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        while ((long)(await waiting.ExecuteScalarAsync(limit.Token))! < 2)
            await Task.Delay(10, limit.Token);
        await tx.CommitAsync();
        return await pending;
    }
}
