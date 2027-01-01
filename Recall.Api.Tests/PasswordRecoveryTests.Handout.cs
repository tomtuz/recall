using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using OtpNet;
using Recall.Api.Auth;
using Recall.Api.Common;
using Recall.Api.Recovery;
using Xunit;

namespace Recall.Api.Tests;

public sealed partial class PasswordRecoveryTests
{
    private const string Access = "/api/v1/admin/access";
    private const string Handout = "/api/v1/auth/password-link";
    private const string Operator = "staff@handout.example";

    private async Task<int> Staff()
    {
        var staff = new AppUser
        {
            Email = Operator,
            DisplayName = "Handout Reader",
            PasswordHash = new PasswordHasher().Hash(oldPassword),
            CreatedAt = DateTime.UtcNow,
            Role = "Administrator",
        };
        db.Users.Add(staff);
        await db.SaveChangesAsync();
        using var login = await client.PostAsJsonAsync(
            "/api/v1/auth/login",
            new LoginRequest(Operator, oldPassword)
        );
        var auth = await login.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<AuthResponse>();
        client.DefaultRequestHeaders.Authorization = new("Bearer", auth!.AccessToken);
        return staff.Id;
    }

    private Task<HttpResponseMessage> Make(int id) =>
        client.PostAsync($"{Access}/{id}/password-link", null);

    private async Task<string> MakeLink()
    {
        using var made = await Make(userId);
        Assert.Equal(HttpStatusCode.OK, made.StatusCode);
        Assert.True(made.Headers.CacheControl?.NoStore);
        var token = (await made.Content.ReadFromJsonAsync<IssuedLink>())!.Token;
        Assert.Equal(64, token.Length);
        return token;
    }

    private Task<HttpResponseMessage> Use(
        string token,
        string? value = null,
        string? code = null
    ) =>
        client.PostAsJsonAsync(
            Handout,
            new
            {
                token,
                newPassword = value ?? password,
                confirmPassword = value ?? password,
                totpCode = code,
            }
        );

    private Task<HttpResponseMessage> Inspect(string token) =>
        client.PostAsJsonAsync(Handout + "/check", new { token });

    [Fact]
    public async Task M4()
    {
        await Start();
        foreach (var login in new[] { false, true })
        {
            if (login)
                await AuthorizeExisting();
            Assert.Equal(
                HttpStatusCode.Forbidden,
                (await client.PostAsJsonAsync(Access, new { })).StatusCode
            );
            Assert.Equal(HttpStatusCode.Forbidden, (await Make(userId)).StatusCode);
        }
        var admin = await Staff();
        var second = await db.OldUserAsync("second@handout.example");
        await db
            .Users.Where(u => u.Id == second)
            .ExecuteUpdateAsync(b => b.SetProperty(u => u.Role, "Administrator"));
        Assert.Equal(HttpStatusCode.Forbidden, (await Make(admin)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Make(second)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Make(100000)).StatusCode);
        for (var i = 0; i < 10; i++)
            await db.OldUserAsync($"peer{i}@handout.example");
        using var page = await client.PostAsJsonAsync(
            Access + "?page=2",
            new { search = "HANDOUT.EXAMPLE" }
        );
        Assert.True(page.Headers.CacheControl?.NoStore);
        var rows = await page.Content.ReadFromJsonAsync<ListResponse<AccessMember>>();
        Assert.Equal(2, rows!.Data.Count);
        Assert.All(rows.Data, u => Assert.Empty(u.History));
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.PostAsJsonAsync(Access + "?page=0", new { })).StatusCode
        );
        Assert.False(logs.Leaked);
    }

    [Fact]
    public async Task M5()
    {
        await Start();
        var sessions = new List<AuthResponse>();
        for (var i = 0; i < 2; i++)
            sessions.Add(
                (await (await Login(oldPassword)).Content.ReadFromJsonAsync<AuthResponse>())!
            );
        var issuer = await Staff();
        var old = await MakeLink();
        var token = await MakeLink();
        Assert.False(old == token);
        var digest = await db
            .Database.SqlQuery<byte[]>(
                $"""SELECT "Digest" AS "Value" FROM "PasswordLinks" WHERE "Digest" IS NOT NULL"""
            )
            .SingleAsync();
        Assert.True(digest.SequenceEqual(PasswordLinkToken.Hash(token)));
        client.DefaultRequestHeaders.Authorization = null;
        var unknown = await Inspect(PasswordLinkToken.Create());
        Assert.Equal(HttpStatusCode.BadRequest, unknown.StatusCode);
        var generic = await unknown.Content.ReadAsStringAsync();
        Assert.Equal(generic, await (await Inspect(old)).Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.BadRequest, (await Use(old)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await Inspect(token)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Use(token, "short")).StatusCode);
        var eight = password[..8];
        Assert.Equal(HttpStatusCode.NoContent, (await Use(token, eight)).StatusCode);
        Assert.Equal(generic, await (await Inspect(token)).Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.BadRequest, (await Use(token)).StatusCode);
        foreach (var session in sessions)
        {
            using var me = new HttpRequestMessage(HttpMethod.Get, "/api/v1/me");
            me.Headers.Authorization = new("Bearer", session.AccessToken);
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(me)).StatusCode);
            using var refresh = await client.PostAsJsonAsync(
                "/api/v1/auth/refresh",
                new RefreshRequest(session.RefreshToken)
            );
            Assert.Equal(HttpStatusCode.Unauthorized, refresh.StatusCode);
        }
        Assert.Equal(HttpStatusCode.Unauthorized, (await Login(oldPassword)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Login(eight)).StatusCode);
        using var staff = await client.PostAsJsonAsync(
            "/api/v1/auth/login",
            new LoginRequest(Operator, oldPassword)
        );
        var auth = await staff.Content.ReadFromJsonAsync<AuthResponse>();
        client.DefaultRequestHeaders.Authorization = new("Bearer", auth!.AccessToken);
        using var history = await client.PostAsJsonAsync(Access, new { search = Email });
        Assert.DoesNotContain(token, await history.Content.ReadAsStringAsync());
        var record = Assert.Single(
            (await history.Content.ReadFromJsonAsync<ListResponse<AccessMember>>())!.Data
        );
        Assert.Equal(userId, record.Id);
        Assert.Equal(2, record.History.Count);
        var used = Assert.Single(record.History, h => h.UsedAt.HasValue);
        Assert.Contains($"#{issuer}", used.Issuer);
        Assert.Equal(clock.GetUtcNow().UtcDateTime, used.IssuedAt);
        Assert.Equal(used.IssuedAt, used.UsedAt);
        Assert.False(logs.Leaked);
    }

    [Fact]
    public async Task M6()
    {
        await Start();
        await Staff();
        var expired = await MakeLink();
        clock.Advance(TimeSpan.FromMinutes(20));
        Assert.Equal(HttpStatusCode.BadRequest, (await Use(expired)).StatusCode);
        Assert.Equal(
            await (await Inspect(PasswordLinkToken.Create())).Content.ReadAsStringAsync(),
            await (await Inspect(expired)).Content.ReadAsStringAsync()
        );
        var token = await MakeLink();
        Task<HttpResponseMessage>[] submissions;
        await using (var held = await db.Database.BeginTransactionAsync())
        {
            await SessionGuard.LockUserAsync(db, userId);
            submissions = [Use(token), Use(token)];
            await using var observer = PostgresCluster.Open(connection);
            var waiting = 0;
            for (var i = 0; i < 180 && waiting < 2; i++)
            {
                await Task.Delay(30);
                waiting = await observer
                    .Database.SqlQuery<int>(
                        $"""
                        SELECT count(*)::int AS "Value" FROM pg_stat_activity
                        WHERE datname=current_database() AND wait_event_type='Lock'
                          AND query LIKE 'SELECT 1 FROM "Users" WHERE "Id"%FOR UPDATE%'
                        """
                    )
                    .SingleAsync();
            }
            Assert.True(waiting >= 2);
            await held.CommitAsync();
        }
        var replies = await Task.WhenAll(submissions);
        Assert.Single(replies, x => x.StatusCode == HttpStatusCode.NoContent);
        Assert.Single(replies, x => x.StatusCode == HttpStatusCode.BadRequest);
        using var scope = app.Services.CreateScope();
        var service = scope.ServiceProvider.GetRequiredService<PasswordLinks>();
        clock.Advance(TimeSpan.FromDays(30));
        await service.PruneAsync(default);
        Assert.Equal(
            0,
            await db
                .Database.SqlQuery<int>(
                    $"""SELECT count(*)::int AS "Value" FROM "PasswordLinks" """
                )
                .SingleAsync()
        );
        Assert.False(logs.Leaked);
    }

    [Fact]
    public async Task M7()
    {
        var secret = TotpService.NewSecret();
        await Start(secret);
        await Staff();
        var token = await MakeLink();
        Assert.Equal(HttpStatusCode.Unauthorized, (await Use(token)).StatusCode);
        var code = new Totp(Base32Encoding.ToBytes(secret)).ComputeTotp();
        Assert.Equal(HttpStatusCode.NoContent, (await Use(token, code: code)).StatusCode);
        Assert.True(await db.Users.AnyAsync(u => u.Id == userId && u.TotpEnabled));
        for (var i = 0; i < 10; i++)
            Assert.Equal(HttpStatusCode.BadRequest, (await Use(token)).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Use(token)).StatusCode);
        Assert.False(logs.Leaked);
    }
}
