using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Recall.Api.Auth;
using Recall.Api.Cards;
using Recall.Api.Common;
using Recall.Api.Library;
using Recall.Api.Pictures;
using Recall.Api.Study;
using Xunit;

namespace Recall.Api.Tests;

public class MoveCardTests(PostgresCluster postgres)
    : IClassFixture<PostgresCluster>,
        IAsyncLifetime
{
    private string connection = null!;
    private WebApplicationFactory<Program> app = null!;
    private HttpClient owner = null!;
    private int course,
        source,
        target,
        card;
    private string PathToCard => $"cards/{card}";
    private object Move => new { fromTopicId = source, topicId = target };

    private static string Key() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));

    private HttpClient Client() =>
        app.CreateClient(
            new WebApplicationFactoryClientOptions
            {
                BaseAddress = new Uri("https://127.0.0.1/api/v1/"),
            }
        );

    public async Task InitializeAsync()
    {
        connection = await postgres.CreateDatabaseAsync();
        app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment("Production")
                .UseSetting("Jwt:Secret", Key())
                .UseSetting("Auth:TotpKey", Key())
                .UseSetting("ConnectionStrings:Default", connection)
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting("Auth:SignUpOpen", "true")
        );
        owner = await Member();
        course = await Create(owner, "courses", new { title = "Course", visibility = "Private" });
        source = await Topic("Before");
        target = await Topic("After");
        card = await Create(
            owner,
            $"topics/{source}/cards",
            new
            {
                question = "Which?",
                answer = "This",
                hint = "Hint",
                tags = "one,two",
                difficulty = 4,
            }
        );
    }

    public async Task DisposeAsync() => await app.DisposeAsync();

    private async Task<HttpClient> Member(bool admin = false)
    {
        var client = Client();
        var email = $"{Guid.NewGuid():N}@example.test";
        var password = Guid.NewGuid().ToString();
        using var joined = await client.PostAsJsonAsync(
            "auth/register",
            new RegisterRequest(email, password, "Reader")
        );
        joined.EnsureSuccessStatusCode();
        if (admin)
        {
            await using var db = PostgresCluster.Open(connection);
            await db
                .Users.Where(u => u.Email == email)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.Role, "Administrator"));
        }
        using var login = await client.PostAsJsonAsync("auth/login", new { email, password });
        login.EnsureSuccessStatusCode();
        var auth = await login.Content.ReadFromJsonAsync<JsonElement>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            auth.GetProperty("accessToken").GetString()
        );
        return client;
    }

    private static async Task<int> Create(HttpClient client, string path, object body)
    {
        using var result = await client.PostAsJsonAsync(path, body);
        Assert.Equal(HttpStatusCode.Created, result.StatusCode);
        return (await result.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt32();
    }

    private Task<int> Topic(string title) =>
        Create(owner, $"courses/{course}/topics", new { title });

    private async Task<CardDto> Read() => (await owner.GetFromJsonAsync<CardDto>(PathToCard))!;

    private static async Task<CardReviewDto> Rate(
        HttpClient client,
        int id,
        Guid key,
        string rating
    )
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"cards/{id}/review")
        {
            Content = JsonContent.Create(new { rating }),
        };
        request.Headers.Add("Idempotency-Key", key.ToString());
        using var result = await client.SendAsync(request);
        result.EnsureSuccessStatusCode();
        return (await result.Content.ReadFromJsonAsync<CardReviewDto>())!;
    }

    [Fact]
    public async Task Only_owner_and_admin_can_move_and_admin_sees_no_progress()
    {
        using var guest = Client();
        using var other = await Member();
        var original = await Read();
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await guest.PatchAsJsonAsync(PathToCard, Move)).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await other.PatchAsJsonAsync(PathToCard, Move)).StatusCode
        );
        (
            await owner.PatchAsJsonAsync($"courses/{course}", new { visibility = "Public" })
        ).EnsureSuccessStatusCode();
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await other.PatchAsJsonAsync(PathToCard, Move)).StatusCode
        );
        SameAnswer.Check(original, await Read());
        using var admin = await Member(true);
        using var moved = await admin.PatchAsJsonAsync(PathToCard, Move);
        moved.EnsureSuccessStatusCode();
        var dto = (await moved.Content.ReadFromJsonAsync<CardDto>())!;
        Assert.Equal(target, dto.TopicId);
        Assert.Null(dto.Reps);
        Assert.Null(dto.DueAt);
        Assert.Null(dto.State);
        (
            await owner.PatchAsJsonAsync(PathToCard, new { fromTopicId = target, topicId = source })
        ).EnsureSuccessStatusCode();
        Assert.Equal(source, (await Read()).TopicId);
    }

    [Fact]
    public async Task Content_picture_and_both_learners_schedules_and_receipts_survive()
    {
        using var upload = new ByteArrayContent(
            Convert.FromBase64String("UklGRhwAAABXRUJQVlA4TA8AAAAvB8ABAAcQ0f/+ByKi/wEA")
        );
        upload.Headers.ContentType = new MediaTypeHeaderValue("image/webp");
        using var response = await owner.PostAsync("media", upload);
        response.EnsureSuccessStatusCode();
        var src = (await response.Content.ReadFromJsonAsync<MediaDto>())!.Src;
        (
            await owner.PatchAsJsonAsync(PathToCard, new { answer = $"![picture]({src})" })
        ).EnsureSuccessStatusCode();
        (
            await owner.PatchAsJsonAsync($"courses/{course}", new { visibility = "Public" })
        ).EnsureSuccessStatusCode();
        using var learner = await Member();
        var copy = await Create(learner, $"courses/{course}/copy", new { });
        await using var db = PostgresCluster.Open(connection);
        var copied = await db
            .Cards.Where(c => c.Topic.CourseId == copy)
            .Select(c => c.Id)
            .SingleAsync();
        var key = Guid.NewGuid();
        var theirs = await Rate(learner, copied, key, "again");
        var mine = await Rate(owner, card, key, "easy");
        var receipts = await db.ReviewReceipts.AsNoTracking().OrderBy(r => r.UserId).ToListAsync();
        var picture = await learner.GetByteArrayAsync(src);
        using var moved = await owner.PatchAsJsonAsync(PathToCard, Move);
        moved.EnsureSuccessStatusCode();
        var actual = (await moved.Content.ReadFromJsonAsync<CardDto>())!;
        SameAnswer.Check(
            mine.Card with
            {
                TopicId = target,
                TopicTitle = "After",
                UpdatedAt = actual.UpdatedAt,
                Links = CardMappings.CardLinks(card, target),
            },
            actual
        );
        var replay = await Rate(owner, card, key, "easy");
        Assert.Equal(target, replay.Card.TopicId);
        Assert.Equal(mine, replay with { Card = mine.Card });
        SameAnswer.Check(theirs, await Rate(learner, copied, key, "again"));
        Assert.Equal(picture, await owner.GetByteArrayAsync(src));
        Assert.Equal(picture, await learner.GetByteArrayAsync(src));
        Assert.Equal(2, receipts.Count);
        Assert.Equal(
            JsonSerializer.Serialize(receipts),
            JsonSerializer.Serialize(
                await db.ReviewReceipts.AsNoTracking().OrderBy(r => r.UserId).ToListAsync()
            )
        );
        var overview = (
            await owner.GetFromJsonAsync<CourseOverviewDto>($"courses/{course}/overview")
        )!;
        Assert.Equal(1, overview.CardCount);
        Assert.Equal(0, overview.Topics.Single(t => t.Id == source).CardCount);
        Assert.Equal(1, overview.Topics.Single(t => t.Id == target).CardCount);
    }

    [Fact]
    public async Task Edit_and_move_are_atomic_and_never_cross_courses()
    {
        var other = await Create(owner, "courses", new { title = "Other" });
        var outside = await Create(owner, $"courses/{other}/topics", new { title = "Elsewhere" });
        var original = await Read();
        foreach (var id in new[] { outside, int.MaxValue })
            Assert.Equal(
                HttpStatusCode.NotFound,
                (
                    await owner.PatchAsJsonAsync(
                        PathToCard,
                        new
                        {
                            fromTopicId = source,
                            topicId = id,
                            answer = "Unwanted",
                        }
                    )
                ).StatusCode
            );
        foreach (
            var invalid in new object[]
            {
                new { topicId = target },
                new { fromTopicId = source },
                new { fromTopicId = source, topicId = 0 },
                new
                {
                    fromTopicId = source,
                    topicId = target,
                    question = "",
                },
            }
        )
            Assert.Equal(
                HttpStatusCode.BadRequest,
                (await owner.PatchAsJsonAsync(PathToCard, invalid)).StatusCode
            );
        SameAnswer.Check(original, await Read());
        (
            await owner.PatchAsJsonAsync(
                PathToCard,
                new
                {
                    fromTopicId = source,
                    topicId = target,
                    answer = "Edited",
                }
            )
        ).EnsureSuccessStatusCode();
        var after = await Read();
        Assert.Equal("Edited", after.Answer);
        Assert.Equal(target, after.TopicId);
        Assert.Equal(original.Id, after.Id);
    }

    [Fact]
    public async Task Import_batch_limit_is_not_a_topic_limit_and_existing_order_is_preserved()
    {
        var batch = Enumerable
            .Range(1, Validation.MaxImportCards)
            .Select(n => new { question = $"Q{n}", answer = "A" });
        (
            await owner.PostAsJsonAsync($"topics/{target}/cards/import", new { cards = batch })
        ).EnsureSuccessStatusCode();
        (await owner.PatchAsJsonAsync(PathToCard, Move)).EnsureSuccessStatusCode();
        var list = (
            await owner.GetFromJsonAsync<ListResponse<CardDto>>($"topics/{target}/cards?pageSize=2")
        )!;
        Assert.Equal(501, list.Meta.TotalItems);
        Assert.Equal(card, list.Data[0].Id);
        Assert.Equal("Q1", list.Data[1].Question);
        var library = (await owner.GetFromJsonAsync<LibraryDto>("library"))!;
        Assert.Equal(card, library.Cards.Last().Id);
        Assert.All(library.Cards, c => Assert.Equal(target, c.TopicId));
    }

    [Fact]
    public async Task Two_moves_from_one_topic_have_one_winner_and_one_conflict()
    {
        var third = await Topic("Third");
        await using var blocker = new NpgsqlConnection(connection);
        await blocker.OpenAsync();
        await using var tx = await blocker.BeginTransactionAsync();
        await using var hold = new NpgsqlCommand(
            """SELECT 1 FROM "Cards" WHERE "Id"=$1 FOR UPDATE""",
            blocker,
            tx
        );
        hold.Parameters.AddWithValue(card);
        await hold.ExecuteNonQueryAsync();
        var requests = Task.WhenAll(
            new[] { target, third }.Select(id =>
                owner.PatchAsJsonAsync(
                    PathToCard,
                    new
                    {
                        fromTopicId = source,
                        topicId = id,
                        answer = $"Into {id}",
                    }
                )
            )
        );
        await WaitForWriters(2);
        await tx.CommitAsync();
        var replies = await requests;
        Assert.Equal(
            [HttpStatusCode.OK, HttpStatusCode.Conflict],
            replies.Select(r => r.StatusCode).Order().ToArray()
        );
        var winner = await replies
            .Single(r => r.IsSuccessStatusCode)
            .Content.ReadFromJsonAsync<CardDto>();
        var saved = await Read();
        Assert.Equal(winner!.TopicId, saved.TopicId);
        Assert.Equal($"Into {saved.TopicId}", saved.Answer);
    }

    [Fact]
    public async Task Destination_deleted_while_saving_leaves_original_text_and_topic()
    {
        var original = await Read();
        await using var blocker = new NpgsqlConnection(connection);
        await blocker.OpenAsync();
        await using var tx = await blocker.BeginTransactionAsync();
        await using var delete = new NpgsqlCommand(
            """DELETE FROM "Topics" WHERE "Id"=$1""",
            blocker,
            tx
        );
        delete.Parameters.AddWithValue(target);
        Assert.Equal(1, await delete.ExecuteNonQueryAsync());
        var pending = owner.PatchAsJsonAsync(
            PathToCard,
            new
            {
                fromTopicId = source,
                topicId = target,
                answer = "Lost",
            }
        );
        await WaitForWriters(1);
        await tx.CommitAsync();
        Assert.Equal(HttpStatusCode.Conflict, (await pending).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await owner.PatchAsJsonAsync(PathToCard, Move)).StatusCode
        );
        SameAnswer.Check(original, await Read());
    }

    private async Task WaitForWriters(int count)
    {
        await using var watch = new NpgsqlConnection(connection);
        await watch.OpenAsync();
        await using var waiting = new NpgsqlCommand(
            """
            SELECT count(*) FROM pg_stat_activity WHERE datname=current_database()
              AND wait_event_type='Lock' AND query LIKE '%"Cards"%'
            """,
            watch
        );
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        while ((long)(await waiting.ExecuteScalarAsync(limit.Token))! < count)
            await Task.Delay(10, limit.Token);
    }
}
