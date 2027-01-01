using System.Buffers.Binary;
using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Recall.Api.Courses;
using Recall.Api.Pictures;
using Xunit;

namespace Recall.Api.Tests;

public partial class PrivatePictureTests
{
    [Fact]
    public async Task Lookup_indexes_include_existing_cards_and_track_writes_by_the_previous_version()
    {
        await using var db = PostgresCluster.Open(await postgres.CreateDatabaseAsync());
        var migration = db.GetService<IMigrator>();
        await migration.MigrateAsync("20261231120000_PictureGrants");
        const string src = "media/0123456789ab.webp";
        const string another = "media/abcdefabcdef.webp";
        var course = await db.OldCourseAsync(
            await db.OldUserAsync("owner@example.test"),
            "LOOKUP01"
        );
        var topic = await db.OldTopicAsync(course);
        await db.OldCardAsync(topic, $"x{src}y", "a");
        await db.OldCardAsync(topic, "Q", another + src + another, src);
        await db.OldCardAsync(topic, "Q", "a", $"![hint]({src})");
        await db.OldCardAsync(topic, src[..12], src[12..]);
        await db.OldCardAsync(topic, src.ToUpperInvariant(), src.Replace(".", "X"));
        await db.Database.MigrateAsync();
        Assert.False(db.Database.HasPendingModelChanges());

        async Task Compare()
        {
            foreach (var path in new[] { src, another, "media/000000000000.webp" })
            {
                var previous = await db
                    .Cards.Where(c =>
                        c.Question.Contains(path)
                        || c.Answer.Contains(path)
                        || (c.Hint != null && c.Hint.Contains(path))
                    )
                    .OrderBy(c => c.Id)
                    .Select(c => c.Id)
                    .ToArrayAsync();
                var indexed = await db
                    .Database.SqlQuery<int>(
                        $"""
                        SELECT "Id" AS "Value" FROM "Cards"
                        WHERE recall_picture_ids("Question", "Answer", "Hint") @> ARRAY[{path.Substring(
                            6,
                            12
                        )}]::text[]
                        ORDER BY "Id"
                        """
                    )
                    .ToArrayAsync();
                Assert.Equal(previous, indexed);
            }
        }

        await Compare();
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""UPDATE "Cards" SET "Question"={another}, "Hint"=NULL"""
        );
        await Compare();
        await migration.MigrateAsync("20261231134903_ReviewReceipts");
        Assert.Equal(
            Enumerable.Repeat($$"""{"Question": "{{another}}"}""", 5),
            await db.RowsAsync("Cards", ["Question"])
        );
        await db.Database.MigrateAsync();
        await Compare();
    }

    [Fact]
    public async Task Legacy_copies_gain_only_still_public_originals_and_schema_can_go_back()
    {
        await using var db = PostgresCluster.Open(await postgres.CreateDatabaseAsync());
        var migrator = db.GetService<IMigrator>();
        const string baseline = "20261225220829_UniqueCourseCodes";
        if (Environment.GetEnvironmentVariable("RECALL_PICTURE_SQL") is { Length: > 0 } output)
            await File.WriteAllTextAsync(
                output,
                migrator.GenerateScript(baseline, "20261231120000_PictureGrants")
            );
        await migrator.MigrateAsync(baseline);
        var author = await db.OldUserAsync("author@example.test");
        var source = await db.OldCourseAsync(author, "FIRST", CourseVisibility.Public);
        var copy = await db.OldCourseAsync(
            await db.OldUserAsync("reader@example.test"),
            "SECOND",
            copiedFrom: source
        );
        const string id = "0123456789ab";
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            INSERT INTO "Media" ("Id","OwnerId","Bytes","CreatedAt")
            VALUES ({id},{author},{Picture()},{DateTime.UtcNow})
            """
        );
        foreach (var course in new[] { source, copy })
            await db.OldCardAsync(await db.OldTopicAsync(course), "", $"media/{id}.webp");
        await db.Database.MigrateAsync();
        Assert.Equal(copy, (await db.PictureGrants.SingleAsync()).CourseId);
        await migrator.MigrateAsync(baseline);
        Assert.Equal(
            1,
            await db.Database.ExecuteSqlAsync(
                $"""UPDATE "Courses" SET "Visibility" = {(int)CourseVisibility.Private} WHERE "Id" = {source}"""
            )
        );
        await db.Database.MigrateAsync();
        Assert.False(await db.PictureGrants.AnyAsync());
        Assert.Equal(1, await db.Media.CountAsync());
    }

    [Fact]
    public async Task Only_a_bounded_clean_still_container_is_saved()
    {
        var connection = await postgres.CreateDatabaseAsync();
        await using var app = Site(connection);
        using var owner = await Member(app);
        var bytes = PictureCodecTests.WithMetadata();
        var huge = Picture();
        BinaryPrimitives.WriteUInt32LittleEndian(huge.AsSpan(21), 4095 | (4095 << 14));
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, (await Upload(owner, huge)).StatusCode);
        Assert.Equal(
            HttpStatusCode.RequestEntityTooLarge,
            (await Upload(owner, new byte[PictureCodec.MaxMediaBytes + 1])).StatusCode
        );
        var corrupt = Picture();
        Array.Clear(corrupt, 25, corrupt.Length - 25);
        Assert.Equal(HttpStatusCode.BadRequest, (await Upload(owner, corrupt)).StatusCode);
        using var uploaded = await Upload(owner, bytes);
        Assert.Equal(HttpStatusCode.Created, uploaded.StatusCode);
        var path = (await uploaded.Content.ReadFromJsonAsync<MediaDto>())!.Src;
        var stored = await owner.GetByteArrayAsync(path);
        Assert.False(stored.SequenceEqual(bytes));
        Assert.Equal(PictureCodec.Result.Ok, PictureCodec.Clean(bytes, out var expected));
        Assert.Equal(expected, stored);
        Assert.Equal(
            "media/" + Convert.ToHexStringLower(SHA256.HashData(bytes).AsSpan(0, 6)) + ".webp",
            path
        );
        await using var db = PostgresCluster.Open(connection);
        Assert.Equal(1, await db.Media.CountAsync());
        Assert.False(db.Database.HasPendingModelChanges());
    }

    [Fact]
    public async Task Upload_accepts_case_insensitive_webp_content_type()
    {
        var connection = await postgres.CreateDatabaseAsync();
        await using var app = Site(connection);
        using var owner = await Member(app);
        using var content = new ByteArrayContent(Picture());
        content.Headers.TryAddWithoutValidation("Content-Type", "Image/WebP");
        using var reply = await owner.PostAsync("media", content);
        Assert.Equal(HttpStatusCode.Created, reply.StatusCode);
    }

    [PictureBrowserFact]
    public async Task Browser_opens_clean_frames_and_rechecks_after_logout()
    {
        var connection = await postgres.CreateDatabaseAsync();
        var root = Environment.GetEnvironmentVariable("RECALL_REGISTRATION_ROOT")!;
        await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseSetting("Jwt:Secret", Key())
                .UseSetting("ConnectionStrings:Default", connection)
                .UseSetting("Auth:CookieSecure", "false")
                .UseSetting("Auth:SignUpOpen", "true")
                .UseSetting("Seed:StudyDeck", "false")
                .UseWebRoot(Path.Combine(root, "wwwroot"))
        );
        app.UseKestrel(0);
        using var client = app.CreateClient();
        var address = client.BaseAddress!;
        Assert.True(address.IsLoopback && address.Port > 0);
        var start = new ProcessStartInfo("node")
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            ArgumentList =
            {
                Path.Combine(root, "..", "..", "tests", "api", "webp.mjs"),
                address.AbsoluteUri,
            },
        };
        start.Environment.Remove("DEBUG");
        start.Environment.Remove("PWDEBUG");
        using var browser = Process.Start(start)!;
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        var progress = browser.StandardOutput.ReadToEndAsync(timeout.Token);
        await browser.WaitForExitAsync(timeout.Token);
        Assert.True(browser.ExitCode == 0, await progress);
        Assert.Contains("200,304,404", await progress);
    }

    private sealed class PictureBrowserFactAttribute : FactAttribute
    {
        public PictureBrowserFactAttribute()
        {
            if (
                string.IsNullOrEmpty(Environment.GetEnvironmentVariable("RECALL_REGISTRATION_ROOT"))
            )
                Skip =
                    "Run node tests/api/run-registration.mjs --all with Chromium and a built website.";
        }
    }
}
