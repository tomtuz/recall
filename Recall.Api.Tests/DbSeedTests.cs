using Microsoft.EntityFrameworkCore;
using Recall.Api.Auth;
using Recall.Api.Data;
using Xunit;

namespace Recall.Api.Tests;

/// <summary>Demo data fills every test database, so its slow password hashes are made only once.</summary>
public class DbSeedTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private async Task<Dictionary<string, string>> SeedAsync()
    {
        await using var db = PostgresCluster.Open(await postgres.CreateDatabaseAsync());
        await db.Database.MigrateAsync();
        await DbSeed.EnsureSeededAsync(db);
        return await db.Users.ToDictionaryAsync(u => u.Email, u => u.PasswordHash);
    }

    [Fact]
    public async Task Demo_accounts_are_hashed_once_and_each_keeps_a_hash_of_its_own()
    {
        var first = await SeedAsync();
        Assert.Equal(first, await SeedAsync());
        Assert.Equal(first.Count, first.Values.Distinct().Count());
        var hasher = new PasswordHasher();
        Assert.True(hasher.Verify("Learner123!", first["learner@recall.local"]));
        Assert.False(hasher.Verify("Author123!", first["learner@recall.local"]));
    }
}
