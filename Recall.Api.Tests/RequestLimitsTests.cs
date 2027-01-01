using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Recall.Api.Auth;
using Recall.Api.Common;
using Recall.Api.Data;
using Xunit;

namespace Recall.Api.Tests;

public class RequestLimitsTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private const string Library = "/api/v1/library",
        Picture = "/api/v1/media/0123456789ab.webp";

    /// <summary>The release's own limits, behind a proxy that names the visitor.</summary>
    private Task<WebApplicationFactory<Program>> CreateAppAsync(
        params (string Name, string Value)[] settings
    ) => ReleaseAppAsync(postgres, settings);

    internal static async Task<WebApplicationFactory<Program>> ReleaseAppAsync(
        PostgresCluster postgres,
        params (string Name, string Value)[] settings
    )
    {
        var connection = await postgres.CreateDatabaseAsync();
        return new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
        {
            host.UseEnvironment("Production")
                .UseSetting(
                    "Auth:TotpKey",
                    Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
                )
                .UseSetting("ConnectionStrings:Default", connection)
                .UseSetting(
                    "Jwt:Secret",
                    Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
                )
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting(ProxyHeaders.Setting, "true");
            foreach (var (name, value) in settings)
                host.UseSetting(name, value);
        });
    }

    private static async Task<HttpResponseMessage> GetAsync(
        HttpClient client,
        string path,
        string visitor
    )
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Add("X-Forwarded-For", visitor);
        return await client.SendAsync(request);
    }

    [Fact]
    public async Task Strict_auth_includes_security_reads_and_health_has_its_own_budget()
    {
        await using var app = await CreateAppAsync(
            ("RateLimiting:AuthPermitLimit", "2"),
            ("RateLimiting:HealthBurst", "1"),
            ("RateLimiting:HealthPerSecond", "1")
        );
        using var client = app.CreateClient();
        const string address = "203.0.113.7";
        foreach (var route in new[] { "sessions", "totp" })
            Assert.Equal(
                HttpStatusCode.Unauthorized,
                (await GetAsync(client, "/api/v1/auth/" + route, address)).StatusCode
            );
        Assert.Equal(
            HttpStatusCode.TooManyRequests,
            (await GetAsync(client, "/api/v1/auth/totp", address)).StatusCode
        );
        Assert.Equal(HttpStatusCode.OK, (await GetAsync(client, "/health", address)).StatusCode);
        Assert.Equal(
            HttpStatusCode.TooManyRequests,
            (await GetAsync(client, "/health", address)).StatusCode
        );
        Assert.Equal(HttpStatusCode.OK, (await GetAsync(client, Library, address)).StatusCode);
    }

    [Fact]
    public async Task A_wrong_content_type_uses_up_no_sign_in_try_and_no_larger_body_limit()
    {
        await using var app = await CreateAppAsync(("RateLimiting:AuthPermitLimit", "2"));
        using var client = app.CreateClient();
        async Task<HttpStatusCode> Text(string path, int size)
        {
            using var body = new StringContent(new string('x', size));
            using var response = await client.PostAsync("/api/v1/" + path, body);
            return response.StatusCode;
        }

        for (var i = 0; i < 4; i++)
            Assert.Equal(HttpStatusCode.UnsupportedMediaType, await Text("auth/login", 10));
        using var login = await client.PostAsJsonAsync(
            "/api/v1/auth/login",
            new LoginRequest("nobody@example.test", Guid.NewGuid().ToString())
        );
        Assert.Equal(HttpStatusCode.Unauthorized, login.StatusCode);
        Assert.Equal(
            HttpStatusCode.RequestEntityTooLarge,
            await Text("topics/1/cards/import", 20_000)
        );
    }

    [Theory]
    [InlineData("utf-16")]
    [InlineData("utf-16, utf-8;q=0.5")]
    [InlineData("iso-8859-1")]
    public async Task Answers_are_UTF_8_whatever_charset_is_asked_for(string charset)
    {
        await using var app = await CreateAppAsync();
        using var client = app.CreateClient();
        client.DefaultRequestHeaders.Add("Accept-Charset", charset);
        foreach (var path in new[] { "courses", "courses/999" })
        {
            using var response = await client.GetAsync("/api/v1/" + path);
            Assert.Equal("utf-8", response.Content.Headers.ContentType?.CharSet);
            Assert.StartsWith("{", await response.Content.ReadAsStringAsync());
        }
    }

    [Fact]
    public async Task Accounts_share_an_address_but_not_upload_import_or_search_budgets()
    {
        static async Task<HttpStatusCode> Upload(HttpClient client)
        {
            using var picture = new ByteArrayContent([1]);
            picture.Headers.ContentType = new MediaTypeHeaderValue("image/webp");
            using var response = await client.PostAsync("/api/v1/media", picture);
            return response.StatusCode;
        }

        await using var app = await CreateAppAsync(
            ("Auth:SignUpOpen", "true"),
            ("RateLimiting:UploadPerMinute", "1"),
            ("RateLimiting:ImportPerMinute", "1"),
            ("RateLimiting:SearchPerMinute", "1")
        );
        using var first = app.CreateClient();
        using var second = app.CreateClient();
        foreach (var client in new[] { first, second })
        {
            using var register = await client.PostAsJsonAsync(
                "/api/v1/auth/register",
                new RegisterRequest(
                    $"{Guid.NewGuid():N}@example.test",
                    Guid.NewGuid().ToString(),
                    "Tester"
                )
            );
            Assert.Equal(HttpStatusCode.Created, register.StatusCode);
            var account = await register.Content.ReadFromJsonAsync<AuthResponse>();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
                "Bearer",
                account!.AccessToken
            );
            Assert.Equal(
                HttpStatusCode.OK,
                (await client.GetAsync("/api/v1/courses?search=one")).StatusCode
            );
            Assert.Equal(HttpStatusCode.BadRequest, await Upload(client));
            Assert.Equal(
                HttpStatusCode.NotFound,
                (
                    await client.PostAsJsonAsync(
                        "/api/v1/topics/5/cards/import",
                        new { cards = Array.Empty<object>() }
                    )
                ).StatusCode
            );
            client.DefaultRequestHeaders.Add("X-Forwarded-For", "203.0.113.12");
            using var refused = await client.GetAsync("/api/v1/topics/5/cards?tag=another");
            Assert.Equal(HttpStatusCode.TooManyRequests, refused.StatusCode);
            Assert.NotNull(refused.Headers.RetryAfter);
            Assert.Equal(HttpStatusCode.TooManyRequests, await Upload(client));
            Assert.Equal(
                HttpStatusCode.TooManyRequests,
                (await client.PostAsJsonAsync("/api/v1/topics/6/cards/import", new { })).StatusCode
            );
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/courses")).StatusCode);
        }
    }

    [Fact]
    public async Task Bound_bodies_and_reject_hidden_characters_before_writes()
    {
        await using var app = await CreateAppAsync(("Auth:SignUpOpen", "true"));
        using var client = app.CreateClient();
        using var register = await client.PostAsJsonAsync(
            "/api/v1/auth/register",
            new RegisterRequest("reader@example.test", Guid.NewGuid().ToString(), "Tester")
        );
        Assert.Equal(HttpStatusCode.Created, register.StatusCode);
        var account = await register.Content.ReadFromJsonAsync<AuthResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            account!.AccessToken
        );
        const string path = "/api/v1/courses";
        foreach (
            var title in new[]
            {
                "a\u0000b",
                "a\u202eb",
                "a\u200bb",
                "line\nbreak",
                new string(' ', 200) + "x",
            }
        )
            Assert.Equal(
                HttpStatusCode.BadRequest,
                (await client.PostAsJsonAsync(path, new { title })).StatusCode
            );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.GetAsync(path + "?search=%E2%80%8B")).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.GetAsync(path + "?search=" + new string('a', 201))).StatusCode
        );
        var huge = new string('a', InputLimits.JsonBytes + 1);
        using var known = new StringContent(huge, System.Text.Encoding.UTF8, "application/json");
        Assert.Equal(
            HttpStatusCode.RequestEntityTooLarge,
            (await client.PostAsync(path, known)).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.RequestEntityTooLarge,
            (await client.PostAsJsonAsync(path, new { title = huge })).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.Created,
            (
                await client.PostAsJsonAsync(
                    path,
                    new { title = new string('ą', 200), description = "First\n\tSecond" }
                )
            ).StatusCode
        );
    }

    // a family, "I want" in Persian with its non-joiner, a Devanagari half letter
    private const string Family = "\U0001F468\u200D\U0001F469\u200D\U0001F467",
        Persian = "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645",
        Hindi = "\u0915\u094D\u200D\u0937";

    [Theory]
    [InlineData("Fam-" + Family + "-pass")]
    [InlineData("Turn\u202Ebase\u2066-pass")]
    [InlineData("Tab\tand\u200Bnothing")]
    public async Task A_password_kept_by_an_older_version_still_signs_in(string password)
    {
        await using var app = await CreateAppAsync();
        using var client = app.CreateClient();
        await using (var scope = app.Services.CreateAsyncScope())
        {
            // as an older version left it: any characters, fewer rounds
            var salt = RandomNumberGenerator.GetBytes(16);
            var key = Rfc2898DeriveBytes.Pbkdf2(
                password,
                salt,
                100_000,
                HashAlgorithmName.SHA256,
                32
            );
            var db = scope.ServiceProvider.GetRequiredService<RecallDbContext>();
            db.Users.Add(
                new AppUser
                {
                    Email = "old@example.test",
                    DisplayName = "Old",
                    Role = "Contributor",
                    CreatedAt = DateTime.UtcNow,
                    PasswordHash =
                        $"100000.{Convert.ToBase64String(salt)}.{Convert.ToBase64String(key)}",
                }
            );
            await db.SaveChangesAsync();
        }
        for (var i = 0; i < 2; i++) // the second time with the hash the first one renewed
            Assert.Equal(
                HttpStatusCode.OK,
                (
                    await client.PostAsJsonAsync(
                        "/api/v1/auth/login",
                        new LoginRequest("old@example.test", password)
                    )
                ).StatusCode
            );
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (
                await client.PostAsJsonAsync(
                    "/api/v1/auth/login",
                    new LoginRequest("old@example.test", password.Replace("\u200D", "") + "!")
                )
            ).StatusCode
        );
    }

    [Fact]
    public async Task Joined_emoji_and_letters_are_text_and_direction_overrides_are_not()
    {
        await using var app = await CreateAppAsync(("Auth:SignUpOpen", "true"));
        using var client = app.CreateClient();
        async Task<HttpStatusCode> Post(string path, object body) =>
            (await client.PostAsJsonAsync(path, body)).StatusCode;
        RegisterRequest Person(string email, string name) =>
            new(email, Guid.NewGuid().ToString(), name);
        const string signUp = "/api/v1/auth/register";
        using var register = await client.PostAsJsonAsync(
            signUp,
            Person("family@example.test", "Ada " + Family)
        );
        Assert.Equal(HttpStatusCode.Created, register.StatusCode);
        var account = await register.Content.ReadFromJsonAsync<AuthResponse>();
        Assert.Equal("Ada " + Family, account!.User.DisplayName);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            await Post(signUp, Person("fam\u200Dily@example.test", "Ada"))
        );
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            account.AccessToken
        );

        using var made = await client.PostAsJsonAsync(
            "/api/v1/courses",
            new { title = Persian + " " + Family, description = Hindi }
        );
        Assert.Equal(HttpStatusCode.Created, made.StatusCode);
        var course = (await made.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>())
            .GetProperty("id")
            .GetInt32();
        using var topic = await client.PostAsJsonAsync(
            $"/api/v1/courses/{course}/topics",
            new { title = Hindi }
        );
        var cards =
            $"/api/v1/topics/{(await topic.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>()).GetProperty("id").GetInt32()}/cards";
        Assert.Equal(
            HttpStatusCode.Created,
            await Post(
                cards,
                new
                {
                    question = Family,
                    answer = Persian,
                    hint = Hindi,
                    tags = Persian,
                }
            )
        );
        Assert.Contains(
            "\"totalItems\":1",
            await client.GetStringAsync("/api/v1/courses?search=" + Uri.EscapeDataString(Persian))
        );

        foreach (
            var code in new[]
            {
                0x202A,
                0x202B,
                0x202C,
                0x202D,
                0x202E,
                0x2066,
                0x2067,
                0x2068,
                0x2069,
                0x200B,
            }
        )
        {
            var turned = $"a{(char)code}b";
            Assert.Equal(
                HttpStatusCode.BadRequest,
                await Post("/api/v1/courses", new { title = turned })
            );
            Assert.Equal(
                HttpStatusCode.BadRequest,
                await Post(signUp, Person("turned@example.test", turned))
            );
            Assert.Equal(
                HttpStatusCode.BadRequest,
                await Post(cards, new { question = turned, answer = "b" })
            );
        }
        Assert.Equal(
            HttpStatusCode.BadRequest,
            await Post("/api/v1/courses", new { title = "\u200D \u200C" })
        ); // nothing to see
    }

    [Fact]
    public async Task A_burst_is_refused_for_one_address_and_for_the_api_only()
    {
        await using var app = await CreateAppAsync(
            ("RateLimiting:ApiBurst", "5"),
            ("RateLimiting:ApiPerSecond", "1")
        );
        using var client = app.CreateClient();
        HttpResponseMessage? refused = null;
        for (var i = 0; i < 40 && refused is null; i++)
        {
            var response = await GetAsync(client, "/api/v1/courses/999999", "203.0.113.7");
            if (response.StatusCode == HttpStatusCode.TooManyRequests)
                refused = response;
            else
                Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        }
        Assert.NotNull(refused);
        Assert.InRange(refused.Headers.RetryAfter!.Delta!.Value.TotalSeconds, 1, 5);
        Assert.True(refused.Headers.CacheControl!.NoStore);
        Assert.Contains("RATE_LIMITED", await refused.Content.ReadAsStringAsync());

        Assert.Equal(
            HttpStatusCode.OK,
            (await GetAsync(client, Library, "203.0.113.8")).StatusCode
        );
        for (var i = 0; i < 20; i++)
        {
            Assert.Equal(
                HttpStatusCode.OK,
                (await GetAsync(client, "/health", "203.0.113.7")).StatusCode
            );
            Assert.Equal(
                HttpStatusCode.NotFound,
                (await GetAsync(client, "/assets/gone.js", "203.0.113.7")).StatusCode
            );
            Assert.Equal(
                HttpStatusCode.NotFound,
                (await GetAsync(client, Picture, "203.0.113.7")).StatusCode
            );
        }
    }

    [Fact]
    public async Task Four_people_at_one_address_open_everything_at_once_and_none_is_refused()
    {
        await using var app = await CreateAppAsync();
        using var client = app.CreateClient();
        // Each: the page start, forty library reads (one after every change) and all 240 pictures of the courses.
        var visits = Enumerable
            .Range(0, 4)
            .SelectMany(_ =>
                Enumerable.Repeat(Library, 40).Concat(Enumerable.Repeat(Picture, 240))
            );
        foreach (var path in visits)
        {
            using var response = await GetAsync(client, path, "198.51.100.20");
            Assert.NotEqual(HttpStatusCode.TooManyRequests, response.StatusCode);
        }
    }

    [Fact]
    public async Task Another_address_of_the_same_IPv6_customer_gets_no_new_password_tries()
    {
        await using var app = await CreateAppAsync(("RateLimiting:AuthPermitLimit", "100"));
        using var client = app.CreateClient();
        async Task<HttpStatusCode> TryAsync(string visitor)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/login")
            {
                Content = JsonContent.Create(
                    new LoginRequest("nobody@example.test", "Wrong-pass-1")
                ),
            };
            request.Headers.Add("X-Forwarded-For", visitor);
            return (await client.SendAsync(request)).StatusCode;
        }

        for (var i = 1; i <= 10; i++)
            Assert.Equal(HttpStatusCode.Unauthorized, await TryAsync($"2001:db8:1:2::{i}"));
        Assert.Equal(HttpStatusCode.TooManyRequests, await TryAsync("2001:db8:1:2::ff"));
        Assert.Equal(HttpStatusCode.Unauthorized, await TryAsync("2001:db8:1:3::1"));
    }

    [Theory]
    [InlineData("203.0.113.7", "203.0.113.7")]
    [InlineData("::ffff:203.0.113.7", "203.0.113.7")]
    [InlineData("2001:db8:1:2:aaaa::1", "2001:db8:1:2::/64")]
    [InlineData("2001:db8:1:2:bbbb::9", "2001:db8:1:2::/64")]
    public void Addresses_of_one_customer_count_as_one(string address, string counted)
    {
        var http = new DefaultHttpContext();
        http.Connection.RemoteIpAddress = IPAddress.Parse(address);
        Assert.Equal(counted, RequestLimits.AddressOf(http));
    }
}
