using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Recall.Api.Pictures;
using Xunit;

namespace Recall.Api.Tests;

public partial class PrivatePictureTests
{
    [Fact]
    public async Task Example_courses_keep_every_picture_after_two_sweeps()
    {
        await using var db = PostgresCluster.Open(await postgres.CreateDatabaseAsync());
        await db.Database.MigrateAsync("20270101040000_PictureRecovery");
        var owner = await db.OldUserAsync("examples@example.test");
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            INSERT INTO "Media" ("Id","OwnerId","Bytes","CreatedAt")
            SELECT lpad(i::text,12,'0'), {owner}, {Picture()}, now() FROM generate_series(1,500) i
            """
        );
        for (var i = 0; i < 20; i++)
        {
            var course = await db.OldCourseAsync(owner, $"DEMO{i:D4}");
            var topic = await db.OldTopicAsync(course);
            for (var j = 0; j < 250; j++)
                db.Cards.Add(
                    new Recall.Api.Cards.Card
                    {
                        TopicId = topic,
                        Question = $"Example question {j}",
                        Answer = j < 25 ? $"media/{i * 25 + j + 1:D12}.webp" : "Example answer",
                    }
                );
        }
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();
        await db.Database.MigrateAsync();
        Assert.Equal(
            500,
            await db
                .Database.SqlQueryRaw<int>(
                    """SELECT count(*)::int AS "Value" FROM recall_used_pictures"""
                )
                .SingleAsync()
        );
        Assert.Equal(5000, await db.Cards.CountAsync());
        var card = await db.Cards.OrderBy(c => c.Id).FirstAsync();
        var config = new ConfigurationBuilder().AddInMemoryCollection().Build();
        config["Pictures:MaxCount"] = "500";
        config["Pictures:MaxBytes"] = "104857600";

        async Task<double> Save(bool check)
        {
            var timer = Stopwatch.StartNew();
            card.Question = Guid.NewGuid().ToString();
            var quota = new PictureQuota(db, owner, config);
            await using var tx = check ? await quota.BeginAsync(default) : null;
            await db.SaveChangesAsync();
            if (check)
                Assert.True(await quota.AcceptAsync(tx, default));
            return timer.Elapsed.TotalMilliseconds;
        }

        await Save(false);
        await Save(true);
        var before = new double[5];
        var after = new double[5];
        for (var i = 0; i < 5; i++)
        {
            before[i] = await Save(false);
            after[i] = await Save(true);
        }
        await PictureQuota.SweepAsync(db, default);
        Assert.Equal(500, await db.Media.CountAsync());
        await AgeAsync(db);
        var sweep = Stopwatch.StartNew();
        await PictureQuota.SweepAsync(db, default);
        sweep.Stop();
        Assert.Equal(500, await db.Media.CountAsync());
        Console.WriteLine(
            $"R84 ms median before={before.Order().ElementAt(2):F2} after={after.Order().ElementAt(2):F2} sweep={sweep.Elapsed.TotalMilliseconds:F2}"
        );
    }
}
