using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Recall.Api.Auth;
using Recall.Api.Common;
using Recall.Api.Data;
using Xunit;

namespace Recall.Api.Tests;

public class AuthHardeningTests
{
    [Fact]
    public void Password_hash_is_versioned_and_old_hashes_still_verify_but_need_rehash()
    {
        var hasher = new PasswordHasher();
        var current = hasher.Hash("correct horse");
        Assert.StartsWith($"{PasswordHasher.Iterations}.", current);
        Assert.True(hasher.Verify("correct horse", current));
        Assert.False(hasher.NeedsRehash(current));

        // A hash written by the previous 100 000-iteration version.
        var salt = RandomNumberGenerator.GetBytes(16);
        var key = Rfc2898DeriveBytes.Pbkdf2(
            "correct horse",
            salt,
            100_000,
            HashAlgorithmName.SHA256,
            32
        );
        var legacy = $"100000.{Convert.ToBase64String(salt)}.{Convert.ToBase64String(key)}";
        Assert.True(hasher.Verify("correct horse", legacy));
        Assert.False(hasher.Verify("wrong", legacy));
        Assert.True(hasher.NeedsRehash(legacy));
    }

    [Fact]
    public void Throttle_admits_at_most_the_limit_and_reset_clears_it()
    {
        var throttle = new AttemptThrottle(3, TimeSpan.FromMinutes(15));
        for (var i = 0; i < 3; i++)
            Assert.Null(throttle.Admit("k"));
        Assert.InRange(
            throttle.Admit("k")!.Value,
            TimeSpan.FromMinutes(14),
            TimeSpan.FromMinutes(15)
        );
        Assert.Null(throttle.Admit("other"));
        throttle.Reset("k");
        Assert.Null(throttle.Admit("k"));
    }

    [Fact]
    public void Throttle_admission_is_atomic_under_concurrency()
    {
        var throttle = new AttemptThrottle(10, TimeSpan.FromMinutes(15));
        var admitted = 0;
        Parallel.For(
            0,
            200,
            _ =>
            {
                if (throttle.Admit("burst") is null)
                    Interlocked.Increment(ref admitted);
            }
        );
        Assert.Equal(10, admitted);
    }

    [Theory]
    [InlineData("a@example.test", true)]
    [InlineData("@example.test", false)]
    [InlineData("a b@example.test", false)]
    [InlineData("r2@ .test", false)]
    [InlineData("a@example..test", false)]
    [InlineData("a@test", false)]
    public void Email_check_rejects_whitespace_and_empty_parts(string email, bool valid) =>
        Assert.Equal(valid, Validation.IsValidEmail(email));

    [Fact]
    public void Recent_auth_requires_an_auth_time_inside_the_window()
    {
        static ClaimsPrincipal With(DateTimeOffset? at) =>
            new(
                new ClaimsIdentity(
                    at is { } t ? [new Claim("auth_time", t.ToUnixTimeSeconds().ToString())] : [],
                    "test"
                )
            );
        Assert.True(SessionGuard.IsRecentAuth(With(DateTimeOffset.UtcNow.AddMinutes(-1))));
        Assert.False(
            SessionGuard.IsRecentAuth(
                With(
                    DateTimeOffset.UtcNow - SessionGuard.RecentAuthMaxAge - TimeSpan.FromMinutes(1)
                )
            )
        );
        Assert.False(SessionGuard.IsRecentAuth(With(null)));
    }

    [Fact]
    public void ValidateJwtSecret_rejects_short_or_invalid_keys()
    {
        var tooShort = Assert.Throws<InvalidOperationException>(() =>
            AuthSetup.ValidateJwtSecret(Convert.ToBase64String(new byte[12]))
        );
        Assert.Contains("32 bytes", tooShort.Message);
        Assert.Throws<InvalidOperationException>(() =>
            AuthSetup.ValidateJwtSecret(Convert.ToBase64String(new byte[31]))
        );
        Assert.Throws<InvalidOperationException>(() =>
            AuthSetup.ValidateJwtSecret("not-valid-base64!!!")
        );
        AuthSetup.ValidateJwtSecret(Convert.ToBase64String(new byte[32]));
    }

    [Fact]
    public void Throttle_bounds_memory_under_live_key_flood_without_locking_out_new_users()
    {
        var throttle = new AttemptThrottle(3, TimeSpan.FromMinutes(15), maxEntries: 100);
        for (var i = 0; i < 4; i++)
            throttle.Admit("victim");
        Assert.NotNull(throttle.Admit("victim"));

        for (var i = 0; i < 1000; i++)
            Assert.Null(throttle.Admit($"flood-{i}"));

        Assert.InRange(throttle.Count, 1, 100);
        Assert.NotNull(throttle.Admit("victim"));
        Assert.Null(throttle.Admit("legit-user"));

        // Default cap (10,000) also stays bounded under >10k live keys.
        var prod = new AttemptThrottle(3, TimeSpan.FromMinutes(15));
        for (var i = 0; i < 11_500; i++)
            Assert.Null(prod.Admit($"ip-{i}"));
        Assert.InRange(prod.Count, 1, 10_000);
        Assert.Null(prod.Admit("fresh-user"));
    }

    [Fact]
    public async Task Throttle_survives_a_flood_from_many_threads_and_keeps_a_blocked_key()
    {
        var throttle = new AttemptThrottle(3, TimeSpan.FromMinutes(15), maxEntries: 200);
        for (var i = 0; i < 4; i++)
            throttle.Admit("victim");

        var threads = Enumerable
            .Range(0, 16)
            .Select(t =>
                Task.Factory.StartNew(
                    () =>
                    {
                        for (var i = 0; i < 20_000; i++)
                            throttle.Admit($"{t}-{i}");
                    },
                    TaskCreationOptions.LongRunning
                )
            )
            .ToArray();
        await Task.WhenAll(threads);

        Assert.InRange(throttle.Count, 1, 200 + threads.Length);
        Assert.NotNull(throttle.Admit("victim"));
    }
}

public class SessionLifecycleTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private static string Key() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));

    private async Task<WebApplicationFactory<Program>> SiteAsync()
    {
        var db = await postgres.CreateDatabaseAsync();
        return new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment("Production")
                .UseSetting("ConnectionStrings:Default", db)
                .UseSetting("Jwt:Secret", Key())
                .UseSetting("Auth:TotpKey", Key())
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting("Auth:SignUpOpen", "true")
                .UseSetting("Seed:StudyDeck", "false")
        );
    }

    [Fact]
    public async Task Dead_refresh_families_are_pruned_and_omitted_while_live_replay_detection_stays_intact()
    {
        await using var app = await SiteAsync();
        using var client = app.CreateClient(
            new() { BaseAddress = new Uri("https://127.0.0.1/api/v1/") }
        );
        var email = "prune@example.test";
        var password = Guid.NewGuid().ToString();
        using var reg = await client.PostAsJsonAsync(
            "auth/register",
            new RegisterRequest(email, password, "Pruner")
        );
        Assert.Equal(HttpStatusCode.Created, reg.StatusCode);
        var account = (await reg.Content.ReadFromJsonAsync<AuthResponse>())!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            account.AccessToken
        );

        var now = DateTime.UtcNow;
        var oldExpiredFamily = Guid.NewGuid();
        var oldRevokedFamily = Guid.NewGuid();
        var recentRevokedFamily = Guid.NewGuid();
        var liveFamily = Guid.NewGuid();
        var oldRotatedRaw = JwtTokenService.GenerateRefreshToken();
        var liveRaw = JwtTokenService.GenerateRefreshToken();

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<RecallDbContext>();
            db.RefreshTokens.AddRange(
                new RefreshToken
                {
                    UserId = account.User.Id,
                    TokenHash = JwtTokenService.HashRefreshToken(
                        JwtTokenService.GenerateRefreshToken()
                    ),
                    FamilyId = oldExpiredFamily,
                    CreatedAt = now.AddDays(-45),
                    ExpiresAt = now.AddDays(-38),
                },
                new RefreshToken
                {
                    UserId = account.User.Id,
                    TokenHash = JwtTokenService.HashRefreshToken(
                        JwtTokenService.GenerateRefreshToken()
                    ),
                    FamilyId = oldRevokedFamily,
                    CreatedAt = now.AddDays(-45),
                    ExpiresAt = now.AddDays(-38),
                    RevokedAt = now.AddDays(-40),
                },
                new RefreshToken
                {
                    UserId = account.User.Id,
                    TokenHash = JwtTokenService.HashRefreshToken(
                        JwtTokenService.GenerateRefreshToken()
                    ),
                    FamilyId = oldRevokedFamily,
                    CreatedAt = now.AddDays(-40),
                    ExpiresAt = now.AddDays(-33),
                    RevokedAt = now.AddDays(-31),
                },
                new RefreshToken
                {
                    UserId = account.User.Id,
                    TokenHash = JwtTokenService.HashRefreshToken(
                        JwtTokenService.GenerateRefreshToken()
                    ),
                    FamilyId = recentRevokedFamily,
                    CreatedAt = now.AddDays(-5),
                    ExpiresAt = now.AddDays(2),
                    RevokedAt = now.AddDays(-1),
                },
                new RefreshToken
                {
                    UserId = account.User.Id,
                    TokenHash = JwtTokenService.HashRefreshToken(oldRotatedRaw),
                    FamilyId = liveFamily,
                    CreatedAt = now.AddDays(-60),
                    ExpiresAt = now.AddDays(-53),
                    RevokedAt = now.AddDays(-60),
                    Device = "Firefox on Linux",
                },
                new RefreshToken
                {
                    UserId = account.User.Id,
                    TokenHash = JwtTokenService.HashRefreshToken(liveRaw),
                    FamilyId = liveFamily,
                    CreatedAt = now.AddHours(-1),
                    ExpiresAt = now.AddDays(6),
                    Device = "Firefox on Linux",
                }
            );
            await db.SaveChangesAsync();
        }

        // Before pruning: /auth/sessions omits families dead past retention, keeps live + recent ended.
        var listed = await client.GetFromJsonAsync<List<SessionDto>>("auth/sessions");
        Assert.NotNull(listed);
        Assert.DoesNotContain(listed, s => s.Id == oldExpiredFamily);
        Assert.DoesNotContain(listed, s => s.Id == oldRevokedFamily);
        Assert.Contains(listed, s => s.Id == recentRevokedFamily && !s.Active);
        var liveListed = Assert.Single(listed, s => s.Id == liveFamily);
        Assert.True(liveListed.Active);
        Assert.Equal(1, liveListed.Rotations);
        Assert.Equal("Firefox on Linux", liveListed.Device);

        // Login prunes dead families past retention while keeping active & recent-ended rows.
        using var login = await client.PostAsJsonAsync(
            "auth/login",
            new LoginRequest(email, password)
        );
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<RecallDbContext>();
            var remaining = await db
                .RefreshTokens.Where(t => t.UserId == account.User.Id)
                .Select(t => t.FamilyId)
                .ToListAsync();
            Assert.DoesNotContain(oldExpiredFamily, remaining);
            Assert.DoesNotContain(oldRevokedFamily, remaining);
            Assert.Contains(recentRevokedFamily, remaining);
            Assert.Equal(2, remaining.Count(id => id == liveFamily));
        }

        // Refresh also prunes dead families past retention.
        var secondExpired = Guid.NewGuid();
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<RecallDbContext>();
            db.RefreshTokens.Add(
                new RefreshToken
                {
                    UserId = account.User.Id,
                    TokenHash = JwtTokenService.HashRefreshToken(
                        JwtTokenService.GenerateRefreshToken()
                    ),
                    FamilyId = secondExpired,
                    CreatedAt = now.AddDays(-50),
                    ExpiresAt = now.AddDays(-43),
                }
            );
            await db.SaveChangesAsync();
        }
        using var rotated = await client.PostAsJsonAsync(
            "auth/refresh",
            new RefreshRequest(account.RefreshToken)
        );
        Assert.Equal(HttpStatusCode.OK, rotated.StatusCode);
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<RecallDbContext>();
            Assert.False(await db.RefreshTokens.AnyAsync(t => t.FamilyId == secondExpired));
        }

        // Replaying the 60-day-old rotated token from the live family still triggers replay revocation.
        using var replay = await client.PostAsJsonAsync(
            "auth/refresh",
            new RefreshRequest(oldRotatedRaw)
        );
        Assert.Equal(HttpStatusCode.Unauthorized, replay.StatusCode);
        Assert.Contains("REFRESH_TOKEN_REUSED", await replay.Content.ReadAsStringAsync());

        using var victimAfterReplay = await client.PostAsJsonAsync(
            "auth/refresh",
            new RefreshRequest(liveRaw)
        );
        Assert.Equal(HttpStatusCode.Unauthorized, victimAfterReplay.StatusCode);
    }

    [Fact]
    public async Task Short_jwt_secret_fails_at_startup_instead_of_first_login()
    {
        var db = await postgres.CreateDatabaseAsync();
        await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment("Production")
                .UseSetting("ConnectionStrings:Default", db)
                .UseSetting("Jwt:Secret", Convert.ToBase64String(new byte[12]))
                .UseSetting("Auth:TotpKey", Key())
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting("Seed:StudyDeck", "false")
        );
        var ex = Assert.Throws<InvalidOperationException>(() => app.CreateClient());
        Assert.Contains("32 bytes", ex.Message);
    }

    [Fact]
    public async Task Blank_refresh_token_body_falls_back_to_cookie_on_refresh_and_logout()
    {
        await using var app = await SiteAsync();
        using var client = app.CreateClient(
            new()
            {
                BaseAddress = new Uri("https://127.0.0.1/api/v1/"),
                HandleCookies = false, // the test sends each cookie itself
            }
        );
        using var reg = new HttpRequestMessage(HttpMethod.Post, "auth/register")
        {
            Content = JsonContent.Create(
                new RegisterRequest("cookie@example.test", Guid.NewGuid().ToString(), "Cookie")
            ),
        };
        reg.Headers.Add("Origin", "https://127.0.0.1");
        using var regRes = await client.SendAsync(reg);
        Assert.Equal(HttpStatusCode.Created, regRes.StatusCode);
        var first = (await regRes.Content.ReadFromJsonAsync<AuthResponse>())!;
        var cookieHeader = string.Join(
            "; ",
            regRes.Headers.GetValues("Set-Cookie").Select(v => v.Split(';')[0])
        );

        // Blank refreshToken without cookie still fails 401.
        using var noCookie = await client.PostAsJsonAsync("auth/refresh", new RefreshRequest(""));
        Assert.Equal(HttpStatusCode.Unauthorized, noCookie.StatusCode);

        // Blank refreshToken with cookie + CSRF falls back to the cookie and rotates.
        using var refreshReq = new HttpRequestMessage(HttpMethod.Post, "auth/refresh")
        {
            Content = JsonContent.Create(new RefreshRequest("")),
        };
        refreshReq.Headers.Add("Cookie", cookieHeader);
        refreshReq.Headers.Add("X-CSRF-Token", first.CsrfToken);
        using var refreshRes = await client.SendAsync(refreshReq);
        Assert.Equal(HttpStatusCode.OK, refreshRes.StatusCode);
        var rotated = (await refreshRes.Content.ReadFromJsonAsync<AuthResponse>())!;
        var rotatedCookies = string.Join(
            "; ",
            refreshRes.Headers.GetValues("Set-Cookie").Select(v => v.Split(';')[0])
        );

        // Whitespace refreshToken on logout also falls back to cookie + CSRF and ends the session.
        using var logoutReq = new HttpRequestMessage(HttpMethod.Post, "auth/logout")
        {
            Content = JsonContent.Create(new RefreshRequest("   ")),
        };
        logoutReq.Headers.Add("Cookie", rotatedCookies);
        logoutReq.Headers.Add("X-CSRF-Token", rotated.CsrfToken);
        using var logoutRes = await client.SendAsync(logoutReq);
        Assert.Equal(HttpStatusCode.NoContent, logoutRes.StatusCode);

        using var meReq = new HttpRequestMessage(HttpMethod.Get, "me");
        meReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", rotated.AccessToken);
        using var meRes = await client.SendAsync(meReq);
        Assert.Equal(HttpStatusCode.Unauthorized, meRes.StatusCode);
    }
}
