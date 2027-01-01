using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using OtpNet;
using Recall.Api.Auth;
using Recall.Api.Data;
using Xunit;

namespace Recall.Api.Tests;

/// <summary>A class that logs in behind one address: right log-ins use up nothing, wrong ones do.</summary>
public class SignInLimitsTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private const string School = "203.0.113.60";

    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now = DateTimeOffset.UnixEpoch;

        public override DateTimeOffset GetUtcNow() => Now;
    }

    private static SignInLimits Limits(int wrong, int all, TimeProvider? clock = null) =>
        new(wrong, all, TimeSpan.FromMinutes(1), clock ?? TimeProvider.System);

    /// <summary>One log-in whose check takes a moment; false = refused.</summary>
    private static async Task<bool> TryAsync(SignInLimits limits, bool right, string who = "school")
    {
        var (entered, wait) = await limits.EnterAsync(who, CancellationToken.None);
        if (entered is null)
        {
            Assert.InRange(wait, TimeSpan.FromMilliseconds(1), TimeSpan.FromMinutes(1));
            return false;
        }
        using var place = entered;
        await Task.Delay(5);
        if (right)
            place.GiveBack();
        return true;
    }

    private static async Task<int> AtOnceAsync(SignInLimits limits, int count, bool right) =>
        (await Task.WhenAll(Enumerable.Range(0, count).Select(_ => TryAsync(limits, right)))).Count(
            entered => entered
        );

    [Fact]
    public async Task Right_ones_wait_for_a_place_and_a_burst_of_wrong_ones_cannot_overshoot()
    {
        var limits = Limits(wrong: 3, all: 100);
        Assert.Equal(50, await AtOnceAsync(limits, 50, right: true));
        Assert.Equal(3, await AtOnceAsync(limits, 50, right: false));
        Assert.Equal(100, await AtOnceAsync(Limits(wrong: 3, all: 100), 120, right: true));
    }

    [Fact]
    public async Task A_new_window_starts_again_and_a_late_answer_counts_in_it()
    {
        var clock = new Clock();
        var limits = Limits(wrong: 1, all: 100, clock);
        Assert.True(await TryAsync(limits, right: false));
        Assert.False(await TryAsync(limits, right: true));
        Assert.True(await TryAsync(limits, right: true, who: "home"));

        clock.Now += TimeSpan.FromMinutes(1);
        var (slow, _) = await limits.EnterAsync("school", CancellationToken.None);
        clock.Now += TimeSpan.FromMinutes(1);
        slow!.Dispose();
        Assert.False(await TryAsync(limits, right: true));
    }

    [Fact]
    public async Task Unfinished_sign_ins_keep_their_places_across_windows()
    {
        var clock = new Clock();
        var limits = Limits(wrong: 1, all: 2, clock);
        using var cancel = new CancellationTokenSource();
        var (first, _) = await limits.EnterAsync("school", cancel.Token);
        using var checking = Assert.IsType<SignInLimits.Place>(first);
        var waiting = limits.EnterAsync("school", cancel.Token);
        Assert.False(waiting.IsCompleted);

        clock.Now += TimeSpan.FromMinutes(1);
        var extra = limits.EnterAsync("school", cancel.Token);
        try
        {
            Assert.True(extra.IsCompletedSuccessfully);
            var (place, retry) = await extra;
            Assert.Null(place);
            Assert.Equal(TimeSpan.FromMinutes(1), retry);
            Assert.True(await TryAsync(limits, right: true, who: "home"));
        }
        finally
        {
            await cancel.CancelAsync();
        }
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => waiting);
        checking.GiveBack();
    }

    [Fact]
    public async Task Somebody_who_gives_up_waiting_leaves_no_trace()
    {
        var limits = Limits(wrong: 1, all: 100);
        var (first, _) = await limits.EnterAsync("school", CancellationToken.None);
        using var leaving = new CancellationTokenSource();
        var waiting = limits.EnterAsync("school", leaving.Token);
        await leaving.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => waiting);
        first!.GiveBack();
        first.Dispose();
        Assert.True(await TryAsync(limits, right: true));
    }

    private sealed record Learner(string Email, string Password);

    private static HttpClient Visitor(WebApplicationFactory<Program> app, string address)
    {
        var client = app.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", address);
        return client;
    }

    private static async Task<HttpStatusCode> RegisterAsync(HttpClient client, Learner who)
    {
        using var answer = await client.PostAsJsonAsync(
            "/api/v1/auth/register",
            new RegisterRequest(who.Email, who.Password, "Learner")
        );
        return answer.StatusCode;
    }

    private static Learner Somebody() =>
        new($"{Guid.NewGuid():N}@example.test", Guid.NewGuid().ToString());

    private static async Task<Learner[]> ClassAsync(WebApplicationFactory<Program> app, int count)
    {
        var learners = await SchoolClass.AddAsync(app, count);
        return [.. learners.Select(one => new Learner(one.Email, SchoolClass.Password))];
    }

    private static async Task<HttpResponseMessage> LogInAsync(
        WebApplicationFactory<Program> app,
        Learner who,
        string? password = null,
        string? code = null,
        string address = School
    )
    {
        using var client = Visitor(app, address);
        return await client.PostAsJsonAsync(
            "/api/v1/auth/login",
            new LoginRequest(who.Email, password ?? who.Password, code)
        );
    }

    private Task<WebApplicationFactory<Program>> CreateAppAsync(
        params (string, string)[] settings
    ) => RequestLimitsTests.ReleaseAppAsync(postgres, [("Auth:SignUpOpen", "true"), .. settings]);

    [Fact]
    public async Task Fifty_learners_log_in_at_the_same_moment_from_one_address()
    {
        await using var app = await CreateAppAsync(); // the release's own numbers
        var learners = await ClassAsync(app, 50);
        var answers = await Task.WhenAll(learners.Select(who => LogInAsync(app, who)));
        Assert.All(answers, answer => Assert.Equal(HttpStatusCode.OK, answer.StatusCode));
        foreach (var answer in answers)
            answer.Dispose();
    }

    [Fact]
    public async Task Thirty_wrong_ones_over_many_accounts_stop_the_address_and_signing_up_is_apart()
    {
        await using var app = await CreateAppAsync();
        var learner = (await ClassAsync(app, 1))[0];
        for (var i = 0; i < 30; i++)
        {
            // known and unknown accounts, and a right log-in between them that clears nothing
            using var wrong = await LogInAsync(app, i % 10 == 0 ? learner : Somebody(), "Wrong-1");
            Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
            if (i != 20)
                continue;
            using var right = await LogInAsync(app, learner);
            Assert.Equal(HttpStatusCode.OK, right.StatusCode);
        }
        using var stopped = await LogInAsync(app, Somebody(), "Wrong-1");
        Assert.Equal(HttpStatusCode.TooManyRequests, stopped.StatusCode);
        Assert.InRange(stopped.Headers.RetryAfter!.Delta!.Value.TotalSeconds, 1, 60);
        Assert.Contains("RATE_LIMITED", await stopped.Content.ReadAsStringAsync());
        using var elsewhere = await LogInAsync(app, learner, address: "203.0.113.61");
        Assert.Equal(HttpStatusCode.OK, elsewhere.StatusCode);

        using var school = Visitor(app, School);
        for (var i = 0; i < 30; i++)
            Assert.Equal(HttpStatusCode.Created, await RegisterAsync(school, Somebody()));
        Assert.Equal(HttpStatusCode.TooManyRequests, await RegisterAsync(school, Somebody()));
    }

    [Fact]
    public async Task Right_ones_have_a_ceiling_too()
    {
        await using var app = await CreateAppAsync(
            ("RateLimiting:AuthPermitLimit", "2"),
            ("RateLimiting:SignInPermitLimit", "5")
        );
        var learner = (await ClassAsync(app, 1))[0];
        for (var i = 0; i < 6; i++)
        {
            using var answer = await LogInAsync(app, learner);
            Assert.Equal(
                i < 5 ? HttpStatusCode.OK : HttpStatusCode.TooManyRequests,
                answer.StatusCode
            );
        }
    }

    [Fact]
    public async Task Being_asked_for_the_code_uses_up_nothing_and_a_wrong_code_does()
    {
        await using var app = await CreateAppAsync(("RateLimiting:AuthPermitLimit", "2"));
        var learners = await ClassAsync(app, 5);
        var secret = TotpService.NewSecret();
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<RecallDbContext>();
            var vault = scope.ServiceProvider.GetRequiredService<TotpVault>();
            foreach (var user in await db.Users.ToListAsync())
                (user.TotpEnabled, user.TotpSecret) = (true, vault.Protect(user.Id, secret));
            await db.SaveChangesAsync();
        }
        async Task<(HttpStatusCode, bool Asked)> Try(Learner who, string? code)
        {
            using var answer = await LogInAsync(app, who, code: code);
            var text = await answer.Content.ReadAsStringAsync();
            return (answer.StatusCode, text.Contains("TOTP_REQUIRED"));
        }
        string Code() => new Totp(Base32Encoding.ToBytes(secret)).ComputeTotp();

        foreach (var who in learners[..4])
        {
            Assert.Equal((HttpStatusCode.Unauthorized, true), await Try(who, null));
            Assert.Equal((HttpStatusCode.OK, false), await Try(who, Code()));
        }
        for (var i = 0; i < 2; i++)
            Assert.Equal((HttpStatusCode.Unauthorized, false), await Try(learners[4], "12345"));
        Assert.Equal((HttpStatusCode.TooManyRequests, false), await Try(learners[4], Code()));
    }
}
