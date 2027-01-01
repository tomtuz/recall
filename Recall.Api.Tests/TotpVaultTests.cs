using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Npgsql;
using Recall.Api.Auth;
using Xunit;

namespace Recall.Api.Tests;

public class TotpVaultTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private static TotpVault Vault() =>
        new(Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)));

    [Fact]
    public void Development_alone_may_use_the_signing_root()
    {
        var config = new ConfigurationManager();
        var jwt = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));
        Assert.Throws<InvalidOperationException>(() => TotpVault.Configure(config, false, jwt));
        var development = TotpVault.Configure(config, true, jwt);
        config["Auth:TotpKey"] = jwt;
        Assert.Throws<InvalidOperationException>(() => TotpVault.Configure(config, false, jwt));
        config["Auth:TotpKey"] = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        var current = TotpVault.Configure(config, false, jwt);
        var seed = TotpService.NewSecret();
        var stored = current.Protect(1, seed);
        var changed = TotpVault.Configure(
            config,
            false,
            Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
        );
        Assert.True(changed.Read(1, stored) == seed);
        Assert.ThrowsAny<CryptographicException>(() => development.Read(1, stored));
    }

    [Fact]
    public async Task Development_without_a_key_starts_again_after_two_step_was_begun()
    {
        var connection = await postgres.CreateDatabaseAsync();
        // Blank settings stand for missing ones, also where user secrets hold a key.
        WebApplicationFactory<Program> App(string key) =>
            new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
                host.UseEnvironment("Development")
                    .UseSetting("ConnectionStrings:Default", connection)
                    .UseSetting("Auth:TotpKey", "")
                    .UseSetting("Jwt:Secret", key)
            );
        static async Task<HttpClient> SignIn(WebApplicationFactory<Program> app, string name)
        {
            var client = app.CreateClient();
            var password = char.ToUpperInvariant(name[0]) + name[1..] + "123!";
            using var login = await client.PostAsJsonAsync(
                "/api/v1/auth/login",
                new LoginRequest($"{name}@recall.local", password)
            );
            var session = await login.Content.ReadFromJsonAsync<AuthResponse>();
            client.DefaultRequestHeaders.Authorization = new("Bearer", session!.AccessToken);
            return client;
        }

        await using (var first = App(""))
        {
            foreach (var name in new[] { "author", "learner" })
            {
                using var client = await SignIn(first, name);
                using var setup = await client.PostAsync("/api/v1/auth/totp/setup", null);
                Assert.Equal(HttpStatusCode.OK, setup.StatusCode);
            }
        }
        await using (var db = PostgresCluster.Open(connection))
            await db
                .Users.Where(u => u.Email == "learner@recall.local")
                .ExecuteUpdateAsync(set => set.SetProperty(u => u.TotpEnabled, true));

        // A configured key that cannot read them still stops the start.
        await using (var other = App(Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))))
            Assert.ThrowsAny<CryptographicException>(() => other.CreateClient());

        await using var second = App("");
        foreach (var name in new[] { "author", "learner" })
        {
            using var client = await SignIn(second, name);
            using var setup = await client.PostAsync("/api/v1/auth/totp/setup", null);
            Assert.Equal(HttpStatusCode.OK, setup.StatusCode);
        }
    }

    [Fact]
    public async Task Rotation_is_atomic_and_only_one_start_needs_the_previous_key()
    {
        var connection = await postgres.CreateDatabaseAsync();
        var old = Vault();
        var key = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        var seed = TotpService.NewSecret();
        await using (var db = PostgresCluster.Open(connection))
        {
            await db.Database.MigrateAsync();
            db.Users.AddRange(
                new AppUser { Email = "first@example.test", TotpSecret = seed },
                new AppUser
                {
                    Email = "next@example.test",
                    TotpSecret = old.Protect(2, seed),
                    TotpEnabled = true,
                }
            );
            await db.SaveChangesAsync();
            await Assert.ThrowsAnyAsync<CryptographicException>(() =>
                new TotpVault(key).UpgradeAsync(db)
            );
        }
        await using (var db = PostgresCluster.Open(connection))
        {
            Assert.True(
                (await db.Users.AsNoTracking().SingleAsync(u => u.Id == 1)).TotpSecret == seed
            );
            await new TotpVault(key, old).UpgradeAsync(db);
        }
        await using var fresh = PostgresCluster.Open(connection);
        var vault = new TotpVault(key);
        await vault.UpgradeAsync(fresh);
        foreach (var row in await fresh.Users.ToListAsync())
        {
            Assert.True(vault.Read(row.Id, row.TotpSecret!) == seed);
            Assert.ThrowsAny<CryptographicException>(() => old.Read(row.Id, row.TotpSecret!));
        }
    }

    [Fact]
    public async Task Pre_upgrade_dump_restores_the_original_enrollment_for_the_old_server()
    {
        var original = await postgres.CreateDatabaseAsync();
        var restored = await postgres.CreateDatabaseAsync();
        var seed = TotpService.NewSecret();
        await using var db = PostgresCluster.Open(original);
        await db.Database.MigrateAsync();
        db.Users.Add(
            new AppUser
            {
                Email = "rollback@example.test",
                TotpSecret = seed,
                TotpEnabled = true,
                TotpLastStep = 12,
            }
        );
        await db.SaveChangesAsync();

        using var limit = new CancellationTokenSource(TimeSpan.FromMinutes(1));
        using var backup = new MemoryStream();
        using (var dump = Pg("pg_dump", original, "-Fc"))
        {
            await dump.StandardOutput.BaseStream.CopyToAsync(backup, limit.Token);
            await dump.WaitForExitAsync(limit.Token);
            Assert.Equal(0, dump.ExitCode);
        }
        await Vault().UpgradeAsync(db);
        Assert.True((await db.Users.AsNoTracking().SingleAsync()).TotpSecret != seed);
        backup.Position = 0;
        using var restore = Pg("pg_restore", restored, "--exit-on-error");
        await backup.CopyToAsync(restore.StandardInput.BaseStream, limit.Token);
        restore.StandardInput.Close();
        await restore.WaitForExitAsync(limit.Token);
        Assert.Equal(0, restore.ExitCode);
        await using var previous = PostgresCluster.Open(restored);
        var user = await previous.Users.SingleAsync();
        Assert.True(user.TotpEnabled && user.TotpSecret == seed && user.TotpLastStep == 12);
    }

    private static Process Pg(string command, string connection, string option)
    {
        var config = new NpgsqlConnectionStringBuilder(connection);
        Assert.Equal("127.0.0.1", config.Host);
        return Process.Start(
            new ProcessStartInfo(Path.Combine(PostgresCluster.Bin, command))
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = command == "pg_dump",
                RedirectStandardInput = command == "pg_restore",
                ArgumentList =
                {
                    "-w",
                    "-h",
                    "127.0.0.1",
                    "-p",
                    config.Port.ToString(),
                    "-U",
                    "postgres",
                    "-d",
                    config.Database!,
                    option,
                },
            }
        )!;
    }

    [Fact]
    public void Protection_is_random_bound_to_the_account_and_authenticated()
    {
        var vault = Vault();
        var seed = TotpService.NewSecret();
        var value = vault.Protect(1, seed);
        Assert.True(value != vault.Protect(1, seed) && !value.Contains(seed));
        Assert.True(vault.Read(1, value) == seed);
        Assert.ThrowsAny<CryptographicException>(() => vault.Read(2, value));
        Assert.ThrowsAny<CryptographicException>(() => Vault().Read(1, value));
        Assert.ThrowsAny<CryptographicException>(() => vault.Read(1, seed));
        Assert.ThrowsAny<CryptographicException>(() => vault.Read(1, value[..^4]));
    }

    [Fact]
    public async Task Legacy_pending_and_enabled_rows_survive_upgrade_and_restart()
    {
        var connection = await postgres.CreateDatabaseAsync();
        var vault = Vault();
        var secrets = new[] { TotpService.NewSecret(), TotpService.NewSecret() };
        await using (var db = PostgresCluster.Open(connection))
        {
            await db.Database.MigrateAsync();
            for (var i = 0; i < secrets.Length; i++)
                db.Users.Add(
                    new AppUser
                    {
                        Email = $"person{i}@example.test",
                        TotpSecret = secrets[i],
                        TotpEnabled = i == 1,
                    }
                );
            await db.SaveChangesAsync();
            await vault.UpgradeAsync(db);
        }
        await using var fresh = PostgresCluster.Open(connection);
        var before = await fresh.Users.AsNoTracking().OrderBy(u => u.Id).ToArrayAsync();
        Assert.Equal(2, before.Length);
        for (var i = 0; i < before.Length; i++)
        {
            var user = before[i];
            Assert.Equal(i == 1, user.TotpEnabled);
            Assert.True(
                user.TotpSecret != secrets[i] && vault.Read(user.Id, user.TotpSecret!) == secrets[i]
            );
        }
        await vault.UpgradeAsync(fresh);
        var after = await fresh.Users.AsNoTracking().OrderBy(u => u.Id).ToArrayAsync();
        Assert.True(
            before.Select(u => u.TotpSecret).SequenceEqual(after.Select(u => u.TotpSecret))
        );
        await Assert.ThrowsAnyAsync<CryptographicException>(() => Vault().UpgradeAsync(fresh));
    }
}
