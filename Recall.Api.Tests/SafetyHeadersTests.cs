using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Recall.Api.Auth;
using Recall.Api.Common;
using Recall.Api.Courses;
using Recall.Api.Data;
using Recall.Api.Pictures;
using Xunit;

namespace Recall.Api.Tests;

public class SafetyHeadersTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    [Fact]
    public async Task Pages_files_and_errors_carry_the_headers_and_only_hashed_files_are_kept()
    {
        var root = Directory.CreateTempSubdirectory("recall-web-");
        try
        {
            root.CreateSubdirectory("assets");
            await File.WriteAllTextAsync(
                Path.Combine(root.FullName, "index.html"),
                "<div id=\"root\"></div>"
            );
            await File.WriteAllTextAsync(
                Path.Combine(root.FullName, "assets", "index-abc123.js"),
                "1;"
            );
            var connection = await postgres.CreateDatabaseAsync();
            await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
                host.UseSetting("ConnectionStrings:Default", connection)
                    .UseSetting(
                        "Jwt:Secret",
                        Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
                    )
                    .UseSetting("Seed:StudyDeck", "false")
                    .UseWebRoot(root.FullName)
            );
            using var client = app.CreateClient();
            using var scope = app.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<RecallDbContext>();
            var card = db.Cards.First(c => c.Topic.Course.Visibility == CourseVisibility.Public);
            card.Hint = "media/123456abcdef.webp";
            var owner = db
                .Topics.Where(t => t.Id == card.TopicId)
                .Select(t => t.Course.OwnerId)
                .Single();
            db.Media.Add(
                new MediaFile
                {
                    Id = "123456abcdef",
                    Bytes = [1],
                    OwnerId = owner,
                    CreatedAt = DateTime.UtcNow,
                }
            );
            await db.SaveChangesAsync();
            const string picture = "/api/v1/media/123456abcdef.webp";
            using var ordinary = await client.GetAsync(picture);
            Assert.Equal(HttpStatusCode.OK, ordinary.StatusCode);
            Assert.True(
                ordinary.Headers.CacheControl!.Private && ordinary.Headers.CacheControl.NoCache
            );
            Assert.NotNull(ordinary.Headers.ETag);
            using var ordinaryLogout = await client.PostAsync("/api/v1/auth/logout", null);
            Assert.Equal("\"cache\"", Header(ordinaryLogout, "Clear-Site-Data"));
            await File.WriteAllTextAsync(Path.Combine(root.FullName, "pwa.txt"), "fixture");
            await File.WriteAllTextAsync(Path.Combine(root.FullName, "sw.js"), "");
            using var logout = await client.PostAsync("/api/v1/auth/logout", null);
            Assert.Equal("\"cache\"", Header(logout, "Clear-Site-Data"));

            foreach (
                var (path, status, cache) in new[]
                {
                    (picture, HttpStatusCode.OK, Header(ordinary, "Cache-Control")),
                    ("/sw.js", HttpStatusCode.OK, "no-cache"),
                    ("/pwa.txt", HttpStatusCode.OK, "no-cache"),
                    ("/", HttpStatusCode.OK, "no-cache"),
                    (
                        "/assets/index-abc123.js",
                        HttpStatusCode.OK,
                        "public, max-age=31536000, immutable"
                    ),
                    ("/api/v1/courses/999999", HttpStatusCode.NotFound, "no-store"),
                    ("/api/v1/library", HttpStatusCode.OK, "no-store"),
                    ("/assets/gone.js", HttpStatusCode.NotFound, null),
                }
            )
            {
                using var response = await client.GetAsync(path);
                Assert.Equal(status, response.StatusCode);
                Assert.Equal(cache, Header(response, "Cache-Control"));
                Assert.Equal("nosniff", Header(response, "X-Content-Type-Options"));
                Assert.Equal("SAMEORIGIN", Header(response, "X-Frame-Options"));
                Assert.Contains(
                    "frame-ancestors 'self'",
                    Header(response, "Content-Security-Policy")
                );
                Assert.Contains("camera=()", Header(response, "Permissions-Policy"));
                Assert.Equal(
                    "strict-origin-when-cross-origin",
                    Header(response, "Referrer-Policy")
                );
            }

            using var text = await client.GetAsync("/pwa.txt");
            Assert.Equal("text/plain; charset=utf-8", text.Content.Headers.ContentType?.ToString());
        }
        finally
        {
            root.Delete(true);
        }
    }

    [Theory]
    [InlineData(
        "/some/page",
        "text/html,application/xhtml+xml,*/*;q=0.8",
        "text/html",
        "This page does not exist"
    )]
    [InlineData("/some/page", "*/*", null, "")]
    [InlineData("/api/v1/nonexistent", "text/html,*/*;q=0.8", "application/json", "NOT_FOUND")]
    public async Task An_unknown_address_answers_a_person_with_a_page_and_a_program_without(
        string path,
        string accept,
        string? type,
        string text
    )
    {
        await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseSetting(
                    "ConnectionStrings:Default",
                    postgres.CreateDatabaseAsync().GetAwaiter().GetResult()
                )
                .UseSetting(
                    "Jwt:Secret",
                    Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
                )
                .UseSetting("Seed:StudyDeck", "false")
        );
        using var client = app.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.TryAddWithoutValidation("Accept", accept);
        using var response = await client.SendAsync(request);
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(type, response.Content.Headers.ContentType?.MediaType);
        var body = await response.Content.ReadAsStringAsync();
        if (text.Length == 0)
            Assert.Empty(body);
        else
            Assert.Contains(text, body);
        Assert.Contains("frame-ancestors 'self'", Header(response, "Content-Security-Policy"));
    }

    [Fact]
    public async Task Production_hides_sql_command_logs_and_refuses_localhost_origins()
    {
        static string Key() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));
        var prodDb = await postgres.CreateDatabaseAsync();
        await using (
            var prod = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
                host.UseEnvironment("Production")
                    .UseSetting("ConnectionStrings:Default", prodDb)
                    .UseSetting("Jwt:Secret", Key())
                    .UseSetting("Auth:TotpKey", Key())
                    .UseSetting("Auth:CookieSecure", "true")
                    .UseSetting("Seed:StudyDeck", "false")
            )
        )
        {
            using var client = prod.CreateClient(
                new() { BaseAddress = new Uri("https://127.0.0.1/") }
            );
            var sqlLog = prod
                .Services.GetRequiredService<ILoggerFactory>()
                .CreateLogger("Microsoft.EntityFrameworkCore.Database.Command");
            Assert.False(sqlLog.IsEnabled(LogLevel.Information));
            Assert.True(sqlLog.IsEnabled(LogLevel.Warning));

            foreach (var origin in new[] { "http://localhost:5173", "http://localhost:25173" })
            {
                using var get = new HttpRequestMessage(HttpMethod.Get, "/api/v1/courses");
                get.Headers.Add("Origin", origin);
                using var read = await client.SendAsync(get);
                Assert.Equal(HttpStatusCode.OK, read.StatusCode);
                Assert.Null(Header(read, "Access-Control-Allow-Origin"));

                using var post = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/login")
                {
                    Content = JsonContent.Create(new { email = "a@example.test", password = "x" }),
                };
                post.Headers.Add("Origin", origin);
                using var denied = await client.SendAsync(post);
                Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
                Assert.Contains("FORBIDDEN_ORIGIN", await denied.Content.ReadAsStringAsync());
            }
        }

        // Setting Cors:AllowedOrigins:0 outside Development allows only that origin.
        var customDb = await postgres.CreateDatabaseAsync();
        await using (
            var custom = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
                host.UseEnvironment("Production")
                    .UseSetting("ConnectionStrings:Default", customDb)
                    .UseSetting("Jwt:Secret", Key())
                    .UseSetting("Auth:TotpKey", Key())
                    .UseSetting("Auth:CookieSecure", "true")
                    .UseSetting("Cors:AllowedOrigins:0", "https://recall.example")
                    .UseSetting("Seed:StudyDeck", "false")
            )
        )
        {
            using var client = custom.CreateClient(
                new() { BaseAddress = new Uri("https://127.0.0.1/") }
            );
            using var allowed = new HttpRequestMessage(HttpMethod.Get, "/api/v1/courses");
            allowed.Headers.Add("Origin", "https://recall.example");
            using var allowedReply = await client.SendAsync(allowed);
            Assert.Equal(
                "https://recall.example",
                Header(allowedReply, "Access-Control-Allow-Origin")
            );
            using var blocked = new HttpRequestMessage(HttpMethod.Get, "/api/v1/courses");
            blocked.Headers.Add("Origin", "http://localhost:5173");
            using var blockedReply = await client.SendAsync(blocked);
            Assert.Null(Header(blockedReply, "Access-Control-Allow-Origin"));
        }

        // Development keeps the local Vite origins, and index 2 adds the Android WebView origin.
        var devDb = await postgres.CreateDatabaseAsync();
        await using (
            var dev = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
                host.UseEnvironment("Development")
                    .UseSetting("ConnectionStrings:Default", devDb)
                    .UseSetting("Jwt:Secret", Key())
                    .UseSetting("Cors:AllowedOrigins:2", "https://localhost")
                    .UseSetting("Seed:StudyDeck", "false")
            )
        )
        {
            using var client = dev.CreateClient();
            var sqlLog = dev
                .Services.GetRequiredService<ILoggerFactory>()
                .CreateLogger("Microsoft.EntityFrameworkCore.Database.Command");
            Assert.False(sqlLog.IsEnabled(LogLevel.Information));
            foreach (
                var origin in new[]
                {
                    "http://localhost:25173",
                    "http://localhost:5173",
                    "https://localhost",
                }
            )
            {
                using var get = new HttpRequestMessage(HttpMethod.Get, "/api/v1/courses");
                get.Headers.Add("Origin", origin);
                using var response = await client.SendAsync(get);
                Assert.Equal(origin, Header(response, "Access-Control-Allow-Origin"));
            }
        }
    }

    [Fact]
    public async Task Every_oversized_request_returns_PAYLOAD_TOO_LARGE()
    {
        var connection = await postgres.CreateDatabaseAsync();
        await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment("Development")
                .UseSetting("ConnectionStrings:Default", connection)
                .UseSetting(
                    "Jwt:Secret",
                    Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
                )
                .UseSetting("Seed:StudyDeck", "false")
        );
        app.UseKestrel(0);
        using var probe = app.CreateClient();
        using var http = new HttpClient { BaseAddress = probe.BaseAddress };

        using var created = await http.PostAsJsonAsync(
            "/api/v1/auth/register",
            new RegisterRequest("big@example.test", Guid.NewGuid().ToString(), "Big")
        );
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var account = (await created.Content.ReadFromJsonAsync<AuthResponse>())!;
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            account.AccessToken
        );

        async Task ExpectTooLarge(string path, byte[] body, string mediaType, bool chunked)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, path)
            {
                Content = chunked
                    ? new ChunkedBytes(body, mediaType)
                    : new ByteArrayContent(body)
                    {
                        Headers = { ContentType = new MediaTypeHeaderValue(mediaType) },
                    },
            };
            if (chunked)
                request.Headers.TransferEncodingChunked = true;
            using var response = await http.SendAsync(request);
            Assert.Equal(HttpStatusCode.RequestEntityTooLarge, response.StatusCode);
            var json = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal(
                "PAYLOAD_TOO_LARGE",
                json.GetProperty("errors")[0].GetProperty("code").GetString()
            );
            Assert.NotEmpty(json.GetProperty("errors")[0].GetProperty("message").GetString()!);
        }

        var bigJson = Encoding.UTF8.GetBytes(
            $$"""{"title":"{{new string('a', InputLimits.JsonBytes + 1024)}}"}"""
        );
        await ExpectTooLarge("/api/v1/courses", bigJson, "application/json", chunked: false);
        await ExpectTooLarge("/api/v1/courses", bigJson, "application/json", chunked: true);

        var bigImport = Encoding.UTF8.GetBytes(
            $$"""{"cards":[{"question":"{{new string('a', InputLimits.ImportBytes + 4096)}}","answer":"A"}]}"""
        );
        await ExpectTooLarge(
            "/api/v1/topics/1/cards/import",
            bigImport,
            "application/json",
            chunked: false
        );
        await ExpectTooLarge(
            "/api/v1/topics/1/cards/import",
            bigImport,
            "application/json",
            chunked: true
        );

        var bigMedia = new byte[PictureCodec.MaxMediaBytes + 1024];
        await ExpectTooLarge("/api/v1/media", bigMedia, "image/webp", chunked: false);
        await ExpectTooLarge("/api/v1/media", bigMedia, "image/webp", chunked: true);
    }

    private sealed class ChunkedBytes : HttpContent
    {
        private readonly byte[] data;

        public ChunkedBytes(byte[] data, string mediaType)
        {
            this.data = data;
            Headers.ContentType = new MediaTypeHeaderValue(mediaType);
        }

        protected override async Task SerializeToStreamAsync(
            Stream stream,
            TransportContext? context
        )
        {
            for (var offset = 0; offset < data.Length; offset += 8192)
            {
                var size = Math.Min(8192, data.Length - offset);
                await stream.WriteAsync(data.AsMemory(offset, size));
            }
        }

        protected override bool TryComputeLength(out long length)
        {
            length = 0;
            return false;
        }
    }

    private static string? Header(HttpResponseMessage response, string name) =>
        response.Headers.TryGetValues(name, out var values) ? string.Join(" | ", values) : null;
}
