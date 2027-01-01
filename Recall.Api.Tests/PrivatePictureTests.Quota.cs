using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Recall.Api.Pictures;
using Xunit;

namespace Recall.Api.Tests;

public partial class PrivatePictureTests
{
    private static async Task AssertFull(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var error = json.GetProperty("errors")[0];
        Assert.Equal("PICTURE_QUOTA", error.GetProperty("code").GetString());
        Assert.Equal(PictureQuota.Message, error.GetProperty("message").GetString());
    }

    [Fact]
    public async Task Concurrent_uploads_reserve_one_slot_and_expired_uploads_are_collected()
    {
        var connection = await postgres.CreateDatabaseAsync();
        await using var site = Site(connection);
        await using var app = site.WithWebHostBuilder(h => h.UseSetting("Pictures:MaxCount", "1"));
        using var owner = await Member(app);
        var files = new[] { Picture(), PictureCodecTests.WithMetadata() };
        var results = await Task.WhenAll(files.Select(f => Upload(owner, f)));
        var winner = Assert.Single(results, r => r.StatusCode == HttpStatusCode.Created);
        await AssertFull(results.Single(r => r != winner));
        using var again = await Upload(owner, files[Array.IndexOf(results, winner)]);
        Assert.Equal(HttpStatusCode.Created, again.StatusCode);
        await using var db = PostgresCluster.Open(connection);
        await PictureQuota.SweepAsync(db, default);
        Assert.Equal(1, await db.Media.CountAsync());
        await db.Database.ExecuteSqlRawAsync(
            """UPDATE "PictureReservations" SET "Expires" = now()"""
        );
        await PictureQuota.SweepAsync(db, default);
        Assert.True(await db.Media.AnyAsync());
        await AgeAsync(db);
        await PictureQuota.SweepAsync(db, default);
        Assert.False(await db.Media.AnyAsync());
    }

    [Fact]
    public async Task Stored_bytes_limit_rolls_back_the_upload()
    {
        var connection = await postgres.CreateDatabaseAsync();
        await using var site = Site(connection);
        await using var app = site.WithWebHostBuilder(h => h.UseSetting("Pictures:MaxBytes", "1"));
        using var owner = await Member(app);
        await AssertFull(await Upload(owner, Picture()));
        await using var db = PostgresCluster.Open(connection);
        Assert.False(await db.Media.AnyAsync());
    }

    [Fact]
    public async Task Import_and_copy_count_distinct_pictures_and_release_the_last_reference()
    {
        var connection = await postgres.CreateDatabaseAsync();
        await using var site = Site(connection);
        await using var app = site.WithWebHostBuilder(h => h.UseSetting("Pictures:MaxCount", "1"));
        using var owner = await Member(app);
        using var other = await Member(app);
        static async Task<(int Course, int Topic, string Src)> Prepare(
            HttpClient client,
            byte[] bytes
        )
        {
            using var upload = await Upload(client, bytes);
            var src = (await upload.Content.ReadFromJsonAsync<MediaDto>())!.Src;
            var course = await Create(
                client,
                "courses",
                new { title = "Book", visibility = "Public" }
            );
            var topic = await Create(client, $"courses/{course}/topics", new { title = "Chapter" });
            return (course, topic, src);
        }
        var a = await Prepare(owner, Picture());
        var b = await Prepare(other, PictureCodecTests.WithMetadata());
        await Create(owner, $"topics/{a.Topic}/cards", new { question = "Q", answer = a.Src });
        var path = $"topics/{b.Topic}/cards/import";
        var batch = new { cards = new[] { new { question = b.Src, answer = b.Src } } };
        (await other.PostAsJsonAsync(path, batch)).EnsureSuccessStatusCode();
        var copy = $"courses/{a.Course}/copy";
        await AssertFull(await other.PostAsync(copy, null));
        await using var db = PostgresCluster.Open(connection);
        var card = await db.Cards.SingleAsync(c => c.TopicId == b.Topic);
        (await other.DeleteAsync($"cards/{card.Id}")).EnsureSuccessStatusCode();
        (await other.PostAsync(copy, null)).EnsureSuccessStatusCode();
        await AssertFull(await other.PostAsJsonAsync(path, batch));
        Assert.False(await db.Cards.AnyAsync(c => c.TopicId == b.Topic));
        await PictureQuota.SweepAsync(db, default);
        Assert.Equal(2, await db.Media.CountAsync());
        await AgeAsync(db);
        await PictureQuota.SweepAsync(db, default);
        Assert.Equal(1, await db.Media.CountAsync());
    }

    private static Task<int> AgeAsync(Recall.Api.Data.RecallDbContext db) =>
        db.Database.ExecuteSqlRawAsync(
            """
            UPDATE "UnusedPictures" SET "Since" = now() - interval '25 hours'
            """
        );

    [Fact]
    public async Task Ungranted_mentions_and_restored_pictures_survive_cleanup()
    {
        await using var db = PostgresCluster.Open(await postgres.CreateDatabaseAsync());
        await db.Database.MigrateAsync();
        var author = await db.OldUserAsync("author@example.test");
        var course = await db.OldCourseAsync(
            await db.OldUserAsync("other@example.test"),
            "EXAMPLE1"
        );
        var topic = await db.OldTopicAsync(course);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            INSERT INTO "Media" ("Id","OwnerId","Bytes","CreatedAt")
            SELECT lpad(i::text,12,'0'), {author}, {Picture()}, now() FROM generate_series(1,4) i
            """
        );
        await PictureQuota.SweepAsync(db, default);
        await AgeAsync(db);
        await db.OldCardAsync(topic, "media/000000000001", "answer", "media/000000000004.webp");
        await db.Database.ExecuteSqlRawAsync(
            """
            UPDATE "Courses" SET "Description" = 'media/000000000002.webp';
            UPDATE "Topics" SET "Summary" = 'media/000000000003.webp';
            UPDATE "Cards" SET "Hint" = NULL;
            """
        );
        await PictureQuota.SweepAsync(db, default);
        Assert.Equal(4, await db.Media.CountAsync());
        await AgeAsync(db);
        await PictureQuota.SweepAsync(db, default);
        Assert.Equal(3, await db.Media.CountAsync());
        Assert.False(await db.Media.AnyAsync(m => m.Id == "000000000004"));
    }

    [Fact]
    public async Task Lowered_limits_allow_edits_and_reductions_but_refuse_growth()
    {
        var connection = await postgres.CreateDatabaseAsync();
        await using var site = Site(connection);
        var config =
            site.Services.GetRequiredService<Microsoft.Extensions.Configuration.IConfiguration>();
        using var owner = await Member(site);
        var course = await Create(owner, "courses", new { title = "Book" });
        var topic = await Create(owner, $"courses/{course}/topics", new { title = "Chapter" });
        using var upload = await Upload(owner, Picture());
        var src = (await upload.Content.ReadFromJsonAsync<MediaDto>())!.Src;
        var id = await Create(owner, $"topics/{topic}/cards", new { question = "Q", answer = src });
        config["Pictures:MaxBytes"] = "1";
        (
            await owner.PatchAsJsonAsync($"cards/{id}", new { question = "Edited" })
        ).EnsureSuccessStatusCode();
        await AssertFull(await Upload(owner, PictureCodecTests.WithMetadata()));
        (
            await owner.PatchAsJsonAsync($"cards/{id}", new { answer = "Removed" })
        ).EnsureSuccessStatusCode();
        await AssertFull(await owner.PatchAsJsonAsync($"cards/{id}", new { answer = src }));
    }
}
