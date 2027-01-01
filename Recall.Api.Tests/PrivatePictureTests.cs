using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Recall.Api.Account;
using Recall.Api.Auth;
using Recall.Api.Cards;
using Recall.Api.Common;
using Recall.Api.Courses;
using Recall.Api.Library;
using Recall.Api.Pictures;
using Xunit;

namespace Recall.Api.Tests;

public partial class PrivatePictureTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    // Generated solid blue 8x8 lossless WebP, no private assets.
    private static byte[] Picture() =>
        Convert.FromBase64String("UklGRhwAAABXRUJQVlA4TA8AAAAvB8ABAAcQ0f/+ByKi/wEA");

    private static string Key() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));

    private const string Marker = "PrivateOnlyCard";
    private static readonly WebApplicationFactoryClientOptions Options = new()
    {
        BaseAddress = new Uri("https://127.0.0.1/api/v1/"),
        HandleCookies = true,
    };

    private static WebApplicationFactory<Program> Site(
        string connection,
        string? signingKey = null
    ) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment("Production")
                .UseSetting("Jwt:Secret", signingKey ?? Key())
                .UseSetting("Auth:TotpKey", Key())
                .UseSetting("ConnectionStrings:Default", connection)
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting("Auth:SignUpOpen", "true")
        );

    private static async Task<HttpClient> Member(WebApplicationFactory<Program> app)
    {
        var client = app.CreateClient(Options);
        using var created = await client.PostAsJsonAsync(
            "auth/register",
            new RegisterRequest(
                $"{Guid.NewGuid():N}@example.test",
                Guid.NewGuid().ToString(),
                "Tester"
            )
        );
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var user = await created.Content.ReadFromJsonAsync<AuthResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            user!.AccessToken
        );
        return client;
    }

    private static async Task<HttpResponseMessage> Upload(HttpClient client, byte[] bytes)
    {
        using var body = new ByteArrayContent(bytes);
        body.Headers.ContentType = new MediaTypeHeaderValue("image/webp");
        return await client.PostAsync("media", body);
    }

    private static async Task<int> Create(HttpClient client, string path, object body)
    {
        using var reply = await client.PostAsJsonAsync(path, body);
        Assert.Equal(HttpStatusCode.Created, reply.StatusCode);
        return (await reply.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>())
            .GetProperty("id")
            .GetInt32();
    }

    [Fact]
    public async Task Picture_ticket_survives_replacing_the_api_and_requires_its_own_valid_signature()
    {
        var connection = await postgres.CreateDatabaseAsync();
        var signingKey = Key();
        string src,
            ticket;
        await using (var app = Site(connection, signingKey))
        {
            using var client = app.CreateClient(Options);
            using var reply = await client.PostAsJsonAsync(
                "auth/register",
                new RegisterRequest("reader@example.test", Guid.NewGuid().ToString(), "Tester")
            );
            ticket = reply
                .Headers.GetValues("Set-Cookie")
                .Single(c => c.StartsWith("recall_picture="))
                .Split(';')[0];
            var user = await reply.Content.ReadFromJsonAsync<AuthResponse>();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
                "Bearer",
                user!.AccessToken
            );
            using var upload = await Upload(client, Picture());
            src = (await upload.Content.ReadFromJsonAsync<MediaDto>())!.Src;
        }
        await using var restarted = Site(connection, signingKey);
        using var visitor = restarted.CreateClient(Options);
        visitor.DefaultRequestHeaders.Add("Cookie", ticket);
        Assert.Equal(HttpStatusCode.OK, (await visitor.GetAsync(src)).StatusCode);
        var service = restarted.Services.GetRequiredService<PictureTicket>();
        var value = ticket.Split('=')[1];
        Assert.True(service.TryRead(value, out var family));
        Assert.False(new PictureTicket(Key()).TryRead(value, out _));
        Assert.False(
            service.TryRead(service.Create(family, DateTimeOffset.UtcNow.AddMinutes(-1)), out _)
        );
        Assert.False(service.TryRead((value[0] == 'A' ? 'B' : 'A') + value[1..], out _));
        Assert.False(service.TryRead(new string('!', value.Length), out _));
        visitor.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            value
        );
        Assert.Equal(HttpStatusCode.NotFound, (await visitor.GetAsync(src)).StatusCode);
    }

    [Fact]
    public async Task Private_course_is_absent_from_every_read_and_copy_surface()
    {
        var connection = await postgres.CreateDatabaseAsync();
        await using var app = Site(connection);
        using var owner = await Member(app);
        using var other = await Member(app);
        using var guest = app.CreateClient(Options);
        using var upload = await Upload(owner, Picture());
        Assert.Equal(HttpStatusCode.Created, upload.StatusCode);
        var src = (await upload.Content.ReadFromJsonAsync<MediaDto>())!.Src;
        var course = await Create(owner, "courses", new { title = Marker, visibility = "Private" });
        var topic = await Create(owner, $"courses/{course}/topics", new { title = Marker });
        var card = await Create(
            owner,
            $"topics/{topic}/cards",
            new { question = Marker, answer = src }
        );

        // The list doubles as a tripwire when a new export or data route is added.
        var reads = new Dictionary<string, string>
        {
            ["/courses/{id:int}"] = $"courses/{course}",
            ["/courses/{id:int}/overview"] = $"courses/{course}/overview",
            ["/courses/{courseId:int}/topics"] = $"courses/{course}/topics",
            ["/topics/{id:int}"] = $"topics/{topic}",
            ["/courses/{courseId:int}/topics/{id:int}"] = $"courses/{course}/topics/{topic}",
            ["/topics/{topicId:int}/cards"] = $"topics/{topic}/cards",
            ["/courses/{courseId:int}/topics/{topicId:int}/cards"] =
                $"courses/{course}/topics/{topic}/cards",
            ["/courses/{courseId:int}/topics/{topicId:int}/cards/{id:int}"] =
                $"courses/{course}/topics/{topic}/cards/{card}",
            ["/cards/{id:int}"] = $"cards/{card}",
            ["/media/{file}"] = src,
        };
        var lists = new[] { "/courses", "/library", "/me", "/me/dashboard", "/review/queue" };
        var routes = app
            .Services.GetRequiredService<EndpointDataSource>()
            .Endpoints.OfType<RouteEndpoint>()
            .Where(e =>
                e.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods.Contains("GET") == true
            )
            .Select(e => e.RoutePattern.RawText!)
            .Where(s => s.StartsWith("/api/v1/") && !s.StartsWith("/api/v1/auth/"))
            .Select(s => s["/api/v1".Length..])
            .Order()
            .ToArray();
        Assert.Equal(reads.Keys.Concat(lists).Order().ToArray(), routes);
        foreach (var path in reads.Values)
        {
            Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(path)).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync(path)).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync(path)).StatusCode);
        }
        foreach (var path in lists.Concat(["/courses?scope=others", "/courses?visibility=private"]))
        {
            var text = await other.GetStringAsync(path[1..]);
            Assert.False(text.Contains(Marker) || text.Contains(src), path);
        }
        // Pagination links repeat the submitted search term, including on an empty page.
        foreach (var client in new[] { other, guest })
        {
            var matches = await client.GetFromJsonAsync<ListResponse<CourseDto>>(
                $"courses?search={Marker}"
            );
            Assert.Empty(matches!.Data);
            Assert.Equal(0, matches.Meta.TotalItems);
            Assert.Contains("search=" + Marker, matches.Links["self"].Href);
        }
        Assert.Contains(Marker, await owner.GetStringAsync("library"));
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await other.GetAsync($"review/queue?courseId={course}")).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await other.PostAsync($"courses/{course}/copy", null)).StatusCode
        );
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync(src[..^5])).StatusCode);

        var own = await Create(other, "courses", new { title = "Other", visibility = "Public" });
        var ownTopic = await Create(other, $"courses/{own}/topics", new { title = "Other" });
        await Create(
            other,
            $"topics/{ownTopic}/cards",
            new { question = "Reference", answer = src }
        );
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync(src)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync(src)).StatusCode);

        var bearer = owner.DefaultRequestHeaders.Authorization;
        owner.DefaultRequestHeaders.Authorization = null;
        using var image = await owner.GetAsync(src);
        Assert.Equal(HttpStatusCode.OK, image.StatusCode);
        Assert.True(image.Headers.CacheControl!.Private && image.Headers.CacheControl.NoCache);
        Assert.False(image.Headers.CacheControl.NoStore);
        Assert.NotNull(image.Headers.ETag);
        owner.DefaultRequestHeaders.IfNoneMatch.Add(new EntityTagHeaderValue("\"stale\""));
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(src)).StatusCode);
        owner.DefaultRequestHeaders.IfNoneMatch.Add(
            new EntityTagHeaderValue(image.Headers.ETag.Tag, isWeak: true)
        );
        using var valid = await owner.GetAsync(src);
        Assert.Equal(HttpStatusCode.NotModified, valid.StatusCode);
        Assert.Equal(image.Headers.ETag, valid.Headers.ETag);
        Assert.True(valid.Headers.CacheControl!.Private && valid.Headers.CacheControl.NoCache);
        Assert.Empty(await valid.Content.ReadAsByteArrayAsync());
        Assert.Equal(HttpStatusCode.NotFound, (await owner.GetAsync($"cards/{card}")).StatusCode);
        owner.DefaultRequestHeaders.Authorization = other.DefaultRequestHeaders.Authorization;
        Assert.Equal(HttpStatusCode.NotFound, (await owner.GetAsync(src)).StatusCode);
        owner.DefaultRequestHeaders.Authorization = bearer;
        await using var db = PostgresCluster.Open(connection);
        await db.RefreshTokens.ExecuteUpdateAsync(b =>
            b.SetProperty(t => t.RevokedAt, DateTime.UtcNow)
        );
        owner.DefaultRequestHeaders.Authorization = null;
        using var revoked = await owner.GetAsync(src);
        Assert.Equal(HttpStatusCode.NotFound, revoked.StatusCode);
        Assert.True(revoked.Headers.CacheControl!.NoStore);
        Assert.Null(revoked.Headers.ETag);
    }

    [Fact]
    public async Task Private_course_is_absent_for_outsiders_after_an_admin_attaches_a_picture()
    {
        var connection = await postgres.CreateDatabaseAsync();
        await using var app = Site(connection);
        using var owner = await Member(app);
        using var other = await Member(app);
        var course = await Create(owner, "courses", new { title = Marker });
        var topic = await Create(owner, $"courses/{course}/topics", new { title = Marker });
        var card = await Create(
            owner,
            $"topics/{topic}/cards",
            new { question = Marker, answer = "A" }
        );
        using var admin = app.CreateClient(Options);
        var account = new RegisterRequest(
            "keeper@example.test",
            Guid.NewGuid().ToString(),
            "Milda Keeper"
        );
        (await admin.PostAsJsonAsync("auth/register", account)).EnsureSuccessStatusCode();
        await using var db = PostgresCluster.Open(connection);
        await db
            .Users.Where(u => u.Email == account.Email)
            .ExecuteUpdateAsync(b => b.SetProperty(u => u.Role, "Administrator"));
        using var login = await admin.PostAsJsonAsync(
            "auth/login",
            new LoginRequest(account.Email, account.Password)
        );
        var auth = await login.Content.ReadFromJsonAsync<AuthResponse>();
        admin.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            auth!.AccessToken
        );
        using var upload = await Upload(admin, Picture());
        var src = (await upload.Content.ReadFromJsonAsync<MediaDto>())!.Src;
        (
            await admin.PatchAsJsonAsync($"cards/{card}", new { answer = src })
        ).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(src)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync(src)).StatusCode);
        var copy = $"courses/{course}/copy";
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsync(copy, null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.PostAsync(copy, null)).StatusCode);
        Assert.False(await db.Courses.AnyAsync(c => c.CopiedFromId == course));
        (
            await owner.PatchAsJsonAsync($"cards/{card}", new { answer = "A" })
        ).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.NotFound, (await owner.GetAsync(src)).StatusCode);
        (
            await owner.PatchAsJsonAsync($"courses/{course}", new { visibility = "Public" })
        ).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsync(copy, null)).StatusCode);
    }

    [Fact]
    public async Task Public_reference_copy_and_independent_upload_have_distinct_rights()
    {
        var connection = await postgres.CreateDatabaseAsync();
        await using var app = Site(connection);
        using var author = await Member(app);
        using var copyOwner = await Member(app);
        using var guest = app.CreateClient(Options);
        using var upload = await Upload(author, Picture());
        Assert.Equal(HttpStatusCode.Created, upload.StatusCode);
        var src = (await upload.Content.ReadFromJsonAsync<MediaDto>())!.Src;
        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync(src)).StatusCode);
        var course = await Create(author, "courses", new { title = "Book", visibility = "Public" });
        var topic = await Create(author, $"courses/{course}/topics", new { title = "Chapter" });
        await Create(
            author,
            $"topics/{topic}/cards",
            new
            {
                question = "Q",
                answer = "A",
                hint = src,
            }
        );
        using var open = await guest.GetAsync(src);
        Assert.Equal(HttpStatusCode.OK, open.StatusCode);
        Assert.True(open.Headers.CacheControl!.Private && open.Headers.CacheControl.NoCache);
        guest.DefaultRequestHeaders.IfNoneMatch.Add(EntityTagHeaderValue.Any);
        Assert.Equal(HttpStatusCode.NotModified, (await guest.GetAsync(src)).StatusCode);
        copyOwner.DefaultRequestHeaders.IfNoneMatch.Add(open.Headers.ETag!);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await copyOwner.GetAsync(src + "?uploaded=true")).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.Created,
            (await copyOwner.PostAsync($"courses/{course}/copy", null)).StatusCode
        );
        (
            await author.PatchAsJsonAsync($"courses/{course}", new { visibility = "Private" })
        ).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync(src)).StatusCode);
        Assert.Equal(HttpStatusCode.NotModified, (await copyOwner.GetAsync(src)).StatusCode);
        var copy = await copyOwner.GetFromJsonAsync<LibraryDto>("library");
        (await copyOwner.DeleteAsync($"cards/{copy!.Cards.Single().Id}")).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.NotFound, (await copyOwner.GetAsync(src)).StatusCode);
        copyOwner.DefaultRequestHeaders.IfNoneMatch.Clear();
        Assert.Equal(HttpStatusCode.Created, (await Upload(copyOwner, Picture())).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await copyOwner.GetAsync(src)).StatusCode);
        Assert.Equal(
            HttpStatusCode.OK,
            (await copyOwner.GetAsync(src + "?uploaded=true")).StatusCode
        );
        await using var db = PostgresCluster.Open(connection);
        Assert.Equal(1, await db.Media.CountAsync());
    }

    [Fact]
    public async Task Picture_visibility_follows_import_move_edit_and_delete_for_each_role()
    {
        var connection = await postgres.CreateDatabaseAsync();
        await using var app = Site(connection);
        using var owner = await Member(app);
        using var other = await Member(app);
        using var admin = await Member(app);
        using var guest = app.CreateClient(Options);
        await using var db = PostgresCluster.Open(connection);
        var who = (await admin.GetFromJsonAsync<ProfileDto>("me"))!;
        await db
            .Users.Where(u => u.Id == who.Id)
            .ExecuteUpdateAsync(b => b.SetProperty(u => u.Role, "Administrator"));
        // The picture ticket resolves both identity and current role through the session family.
        admin.DefaultRequestHeaders.Authorization = null;
        using var upload = await Upload(owner, Picture());
        var src = (await upload.Content.ReadFromJsonAsync<MediaDto>())!.Src;
        var course = await Create(owner, "courses", new { title = "Study", visibility = "Public" });
        var a = await Create(owner, $"courses/{course}/topics", new { title = "A" });
        var b = await Create(owner, $"courses/{course}/topics", new { title = "B" });

        async Task Access(bool visible)
        {
            var shared = visible ? HttpStatusCode.OK : HttpStatusCode.NotFound;
            foreach (
                var (client, expected) in new[]
                {
                    (guest, shared),
                    (owner, HttpStatusCode.OK),
                    (other, shared),
                    (admin, HttpStatusCode.OK),
                }
            )
            {
                using var result = await client.GetAsync(src);
                Assert.Equal(expected, result.StatusCode);
                if (!visible && expected == HttpStatusCode.NotFound)
                    Assert.Null(result.Headers.ETag);
            }
            Assert.Equal(
                HttpStatusCode.NotFound,
                (await other.GetAsync(src + "?uploaded=true")).StatusCode
            );
            Assert.Equal(
                HttpStatusCode.NotFound,
                (await admin.GetAsync(src + "?uploaded=true")).StatusCode
            );
        }

        await Access(false);
        var cards = new[]
        {
            new { question = $"![a]({src}) {src}", answer = "A" },
            new { question = "B", answer = src },
        };
        using var batch = await owner.PostAsJsonAsync($"topics/{a}/cards/import", new { cards });
        batch.EnsureSuccessStatusCode();
        var imported = (await batch.Content.ReadFromJsonAsync<CardImportDto>())!.Cards;
        var first = $"cards/{imported[0].Id}";
        await Access(true);
        (await owner.DeleteAsync($"cards/{imported[1].Id}")).EnsureSuccessStatusCode();
        (
            await owner.PatchAsJsonAsync(first, new { fromTopicId = a, topicId = b })
        ).EnsureSuccessStatusCode();
        await Access(true);
        (
            await owner.PatchAsJsonAsync(first, new { question = "Without", hint = src })
        ).EnsureSuccessStatusCode();
        await Access(true);
        (await owner.PatchAsJsonAsync(first, new { hint = "" })).EnsureSuccessStatusCode();
        await Access(false);
        (await owner.PatchAsJsonAsync(first, new { answer = src })).EnsureSuccessStatusCode();
        await Access(true);
        (
            await owner.PatchAsJsonAsync($"courses/{course}", new { visibility = "Private" })
        ).EnsureSuccessStatusCode();
        await Access(false);
        (
            await owner.PatchAsJsonAsync($"courses/{course}", new { visibility = "Public" })
        ).EnsureSuccessStatusCode();
        await Access(true);
        (await owner.DeleteAsync(first)).EnsureSuccessStatusCode();
        await Access(false);
    }
}
