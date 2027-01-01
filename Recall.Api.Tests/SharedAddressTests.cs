using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Recall.Api.Auth;
using Xunit;

namespace Recall.Api.Tests;

/// <summary>A class behind one address: each verified account has its own budget, and nobody gets
/// one with a token the server did not accept.</summary>
public class SharedAddressTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private const int Burst = 20;

    private static readonly (string, string)[] Small =
    [
        ("Auth:SignUpOpen", "true"),
        ("RateLimiting:ApiBurst", $"{Burst}"),
        ("RateLimiting:ApiPerSecond", "1"),
    ];

    private Task<WebApplicationFactory<Program>> CreateAppAsync(
        params (string Name, string Value)[] more
    ) => RequestLimitsTests.ReleaseAppAsync(postgres, [.. Small, .. more]);

    /// <summary>Everybody here comes from the same address.</summary>
    private static HttpClient Visitor(WebApplicationFactory<Program> app, string? token = null)
    {
        var client = app.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", "203.0.113.50");
        if (token != null)
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
                "Bearer",
                token
            );
        return client;
    }

    private static async Task<string> RegisterAsync(WebApplicationFactory<Program> app)
    {
        using var client = Visitor(app);
        using var answer = await client.PostAsJsonAsync(
            "/api/v1/auth/register",
            new RegisterRequest(
                $"{Guid.NewGuid():N}@example.test",
                Guid.NewGuid().ToString(),
                "Learner"
            )
        );
        Assert.Equal(HttpStatusCode.Created, answer.StatusCode);
        return (await answer.Content.ReadFromJsonAsync<AuthResponse>())!.AccessToken;
    }

    private static async Task<HttpStatusCode> ReadAsync(HttpClient client)
    {
        using var answer = await client.GetAsync("/api/v1/courses");
        return answer.StatusCode;
    }

    /// <summary>How many requests are answered before one is refused.</summary>
    private static async Task<int> UntilRefusedAsync(HttpClient client)
    {
        for (var asked = 0; asked < 200; asked++)
            if (await ReadAsync(client) == HttpStatusCode.TooManyRequests)
                return asked;
        throw new InvalidOperationException("200 requests and none was refused");
    }

    [Fact]
    public async Task One_account_that_floods_is_stopped_and_its_neighbours_are_not()
    {
        await using var app = await CreateAppAsync();
        using var flood = Visitor(app, await RegisterAsync(app));
        using var neighbour = Visitor(app, await RegisterAsync(app));
        using var guest = Visitor(app);

        Assert.True(await UntilRefusedAsync(flood) >= Burst);
        Assert.Equal(HttpStatusCode.OK, await ReadAsync(neighbour));
        Assert.Equal(HttpStatusCode.OK, await ReadAsync(guest));

        await UntilRefusedAsync(guest);
        Assert.Equal(HttpStatusCode.OK, await ReadAsync(neighbour));

        // another address is no new budget for the same account
        flood.DefaultRequestHeaders.Remove("X-Forwarded-For");
        flood.DefaultRequestHeaders.Add("X-Forwarded-For", "203.0.113.51");
        Assert.InRange(await UntilRefusedAsync(flood), 0, Burst / 2);
    }

    [Fact]
    public async Task A_token_the_server_does_not_accept_counts_for_the_address()
    {
        await using var app = await CreateAppAsync();
        var real = await RegisterAsync(app);
        var ended = await RegisterAsync(app);
        using (var leaving = Visitor(app, ended))
        using (var left = await leaving.PostAsync("/api/v1/auth/logout", null))
            Assert.Equal(HttpStatusCode.NoContent, left.StatusCode);
        using var guest = Visitor(app);
        await UntilRefusedAsync(guest);

        var signature = real.LastIndexOf('.') + 1;
        var forged = real[..signature] + new string('A', real.Length - signature);
        foreach (var token in new[] { "made-up", forged, ended })
        {
            using var client = Visitor(app, token);
            client.DefaultRequestHeaders.Add("Cookie", $"recall_picture={Guid.NewGuid():N}");
            client.DefaultRequestHeaders.Add("X-User-Id", "1");
            Assert.InRange(await UntilRefusedAsync(client), 0, Burst / 2);
        }
        using var learner = Visitor(app, real);
        Assert.True(await UntilRefusedAsync(learner) >= Burst); // nothing was taken from it
    }

    [Fact]
    public async Task Many_accounts_at_one_address_meet_its_ceiling()
    {
        await using var app = await CreateAppAsync(
            ("RateLimiting:AddressBurst", "30"),
            ("RateLimiting:AddressPerSecond", "1")
        );
        var tokens = new[] { await RegisterAsync(app), await RegisterAsync(app) };
        using var first = Visitor(app, tokens[0]);
        using var second = Visitor(app, tokens[1]);
        for (var i = 0; i < Burst - 2; i++)
            Assert.Equal(HttpStatusCode.OK, await ReadAsync(first));
        Assert.InRange(await UntilRefusedAsync(second), 1, Burst - 2);

        second.DefaultRequestHeaders.Remove("X-Forwarded-For");
        second.DefaultRequestHeaders.Add("X-Forwarded-For", "203.0.113.51");
        Assert.Equal(HttpStatusCode.OK, await ReadAsync(second));
    }

    [Fact]
    public async Task Fifty_learners_at_one_address_ask_for_a_lesson_at_once()
    {
        // the release's own numbers: as many calls as fifty people make in two minutes of rating
        await using var app = await RequestLimitsTests.ReleaseAppAsync(postgres);
        foreach (var learner in await SchoolClass.AddAsync(app, 50))
        {
            using var client = Visitor(app, learner.AccessToken);
            for (var i = 0; i < 27; i++)
                Assert.Equal(HttpStatusCode.OK, await ReadAsync(client));
        }
    }
}
