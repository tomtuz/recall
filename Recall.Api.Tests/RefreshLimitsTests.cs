using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Mvc.Testing;
using Recall.Api.Auth;
using Xunit;

namespace Recall.Api.Tests;

/// <summary>Opening the page again and signing out, for a class behind one address.</summary>
public class RefreshLimitsTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private const string School = "203.0.113.70";

    private Task<WebApplicationFactory<Program>> CreateAppAsync(
        params (string, string)[] settings
    ) => RequestLimitsTests.ReleaseAppAsync(postgres, [("Auth:SignUpOpen", "true"), .. settings]);

    private static HttpClient Visitor(
        WebApplicationFactory<Program> app,
        string? bearer = null,
        string address = School
    )
    {
        var client = app.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", address);
        if (bearer != null)
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
                "Bearer",
                bearer
            );
        return client;
    }

    private static string MadeUp() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));

    /// <summary>The status, and the next token after a refresh that was let in.</summary>
    private static async Task<(HttpStatusCode Status, string Next, string Text)> SendAsync(
        WebApplicationFactory<Program> app,
        string what,
        string token,
        string? bearer = null
    )
    {
        using var client = Visitor(app, bearer);
        using var answer = await client.PostAsJsonAsync(
            $"/api/v1/auth/{what}",
            new RefreshRequest(token)
        );
        var next =
            what == "refresh" && answer.IsSuccessStatusCode
                ? (await answer.Content.ReadFromJsonAsync<AuthResponse>())!.RefreshToken
                : "";
        return (answer.StatusCode, next, await answer.Content.ReadAsStringAsync());
    }

    private static async Task SpendUnknownAsync(WebApplicationFactory<Program> app, string what)
    {
        for (var i = 0; i < 30; i++)
        {
            var token = i % 2 == 0 ? MadeUp() : "not-a-token";
            Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(app, what, token)).Status);
        }
        Assert.Equal(HttpStatusCode.TooManyRequests, (await SendAsync(app, what, MadeUp())).Status);
    }

    [Fact]
    public async Task Fifty_learners_refresh_in_the_same_moment_and_again_beside_made_up_tokens()
    {
        await using var app = await CreateAppAsync(); // the release's own numbers
        var learners = await SchoolClass.AddAsync(app, 50);
        var opened = await Task.WhenAll(
            learners.Select(one => SendAsync(app, "refresh", one.RefreshToken))
        );
        Assert.All(opened, answer => Assert.Equal(HttpStatusCode.OK, answer.Status));

        await SpendUnknownAsync(app, "refresh");
        var later = await Task.WhenAll(
            opened.Select(answer => SendAsync(app, "refresh", answer.Next))
        );
        Assert.All(later, answer => Assert.Equal(HttpStatusCode.OK, answer.Status));
    }

    [Fact]
    public async Task A_used_token_ends_its_family_whatever_was_counted_before()
    {
        await using var app = await CreateAppAsync(
            ("RateLimiting:RefreshBurst", "2"),
            ("RateLimiting:RefreshPerSecond", "1")
        );
        var learners = await SchoolClass.AddAsync(app, 2);
        var stolen = learners[0].RefreshToken;
        var (_, live, _) = await SendAsync(app, "refresh", stolen);
        await SpendUnknownAsync(app, "refresh");
        await SendAsync(app, "refresh", learners[1].RefreshToken); // the ceiling is used up too

        var replay = await SendAsync(app, "refresh", stolen);
        Assert.Equal(HttpStatusCode.Unauthorized, replay.Status);
        Assert.Contains("REFRESH_TOKEN_REUSED", replay.Text);
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(app, "refresh", live)).Status);
    }

    [Fact]
    public async Task Real_sessions_have_a_ceiling_that_lets_them_in_a_moment_later()
    {
        await using var app = await CreateAppAsync(
            ("RateLimiting:RefreshBurst", "3"),
            ("RateLimiting:RefreshPerSecond", "1")
        );
        var token = (await SchoolClass.AddAsync(app, 1))[0].RefreshToken;
        using var client = Visitor(app);
        for (var i = 0; i < 20; i++)
        {
            using var answer = await client.PostAsJsonAsync(
                "/api/v1/auth/refresh",
                new RefreshRequest(token)
            );
            if (answer.StatusCode == HttpStatusCode.TooManyRequests)
            {
                Assert.InRange(i, 3, 10);
                Assert.InRange(answer.Headers.RetryAfter!.Delta!.Value.TotalSeconds, 1, 2);
                await Task.Delay(1500);
                // refused is not used: the same token is still good
                Assert.Equal(HttpStatusCode.OK, (await SendAsync(app, "refresh", token)).Status);
                return;
            }
            token = (await answer.Content.ReadFromJsonAsync<AuthResponse>())!.RefreshToken;
        }
        Assert.Fail("20 refreshes and none was refused");
    }

    [Fact]
    public async Task Signing_out_is_never_refused_to_somebody_signed_in()
    {
        await using var app = await CreateAppAsync(
            ("RateLimiting:ApiBurst", "5"),
            ("RateLimiting:ApiPerSecond", "1")
        );
        var learners = await SchoolClass.AddAsync(app, 3);
        await SpendUnknownAsync(app, "logout");
        using var guest = Visitor(app);
        using var busy = Visitor(app, learners[0].AccessToken);
        foreach (var client in new[] { guest, busy }) // both budgets are used up
        {
            var refused = false;
            for (var i = 0; i < 40 && !refused; i++)
            {
                using var answer = await client.GetAsync("/api/v1/courses");
                refused = answer.StatusCode == HttpStatusCode.TooManyRequests;
            }
            Assert.True(refused);
        }

        using var bearerOnly = await busy.PostAsync("/api/v1/auth/logout", null);
        Assert.Equal(HttpStatusCode.NoContent, bearerOnly.StatusCode);
        // the access token ran out: only the refresh token says who it is
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await SendAsync(app, "logout", learners[1].RefreshToken)).Status
        );
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await SendAsync(app, "logout", learners[2].RefreshToken, "ran-out")).Status
        );
    }
}
