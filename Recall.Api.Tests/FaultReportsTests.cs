using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading.Channels;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Recall.Api.Auth;
using Recall.Api.Faults;
using Xunit;

namespace Recall.Api.Tests;

public class FaultReportsTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private const string Plain = """{"release":"r1","kind":"error"}""";
    private const string Detailed = """{"release":"r1","kind":"error","diagnostics":{}}""";

    /// <summary>Stands in for the receiver on one loopback port: HTTP for reports, UDP for the traffic watch.</summary>
    private sealed class Receiver : IDisposable
    {
        private readonly TcpListener listener;
        private readonly UdpClient udp;
        private readonly Channel<string> got = Channel.CreateUnbounded<string>();
        private readonly bool answers;

        public Receiver(bool answers = true)
        {
            this.answers = answers;
            (listener, udp) = OnePort();
            _ = Accept();
        }

        // Windows keeps some numbers for itself that are free for TCP only: then another one
        private static (TcpListener, UdpClient) OnePort()
        {
            for (var left = 20; ; left--)
            {
                var tcp = new TcpListener(IPAddress.Loopback, 0);
                tcp.Start();
                try
                {
                    return (tcp, new UdpClient((IPEndPoint)tcp.LocalEndpoint));
                }
                catch (SocketException) when (left > 0)
                {
                    tcp.Stop();
                }
            }
        }

        public string Url => $"http://{listener.LocalEndpoint}";

        private async Task Accept()
        {
            while (true)
            {
                var client = await listener.AcceptTcpClientAsync();
                if (answers)
                    _ = Answer(client); // else: takes the call and stays silent
            }
        }

        private async Task Answer(TcpClient client)
        {
            using var stream = client.GetStream();
            var text = "";
            var chunk = new byte[65536];
            while (
                !text.Contains("\r\n\r\n")
                || text.Length < text.IndexOf("\r\n\r\n") + 4 + Length(text)
            )
                text += Encoding.UTF8.GetString(chunk, 0, await stream.ReadAsync(chunk));
            await stream.WriteAsync(
                "HTTP/1.1 202 Accepted\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"u8.ToArray()
            );
            got.Writer.TryWrite(text);
        }

        private static int Length(string text) =>
            int.Parse(text.Split("Content-Length: ", 2)[1].Split('\r')[0]);

        public async Task<string> Next() =>
            await got.Reader.ReadAsync().AsTask().WaitAsync(TimeSpan.FromSeconds(10));

        public bool Empty => got.Reader.Count == 0;

        public async Task<string> Packet() =>
            Encoding.UTF8.GetString(
                (await udp.ReceiveAsync().WaitAsync(TimeSpan.FromSeconds(10))).Buffer
            );

        public void Dispose()
        {
            listener.Stop();
            udp.Dispose();
        }
    }

    private static string Key() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));

    private async Task<WebApplicationFactory<Program>> App(string? receiver, string? webRoot = null)
    {
        var database = await postgres.CreateDatabaseAsync();
        return new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            (webRoot is null ? host : host.UseWebRoot(webRoot))
                .UseEnvironment("Production")
                .UseSetting("Jwt:Secret", Key())
                .UseSetting("Auth:TotpKey", Key())
                .UseSetting("ConnectionStrings:Default", database)
                .UseSetting("Proxy:TrustForwardedHeaders", "true")
                .UseSetting("Faults:Receiver", receiver)
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting("Auth:SignUpOpen", "true")
        );
    }

    private static HttpClient Page(WebApplicationFactory<Program> app)
    {
        var client = app.CreateClient(new() { BaseAddress = new Uri("https://127.0.0.1/") });
        client.DefaultRequestHeaders.Add("X-Forwarded-For", "203.0.113.77");
        client.DefaultRequestHeaders.Add("X-Forwarded-Proto", "https");
        client.DefaultRequestHeaders.TryAddWithoutValidation(
            "User-Agent",
            "Mozilla/5.0 Firefox/140.0"
        );
        return client;
    }

    private static async Task<HttpStatusCode> Send(
        HttpClient client,
        string body,
        Action<HttpRequestMessage>? change = null,
        string path = FaultReports.Path
    )
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, path)
        {
            Content = new StringContent(body, Encoding.UTF8, "application/json"),
        };
        change?.Invoke(request);
        using var answer = await client.SendAsync(request);
        return answer.StatusCode;
    }

    [Fact]
    public async Task Only_the_report_and_the_address_reach_the_receiver()
    {
        using var receiver = new Receiver();
        await using var app = await App(receiver.Url);
        using var page = Page(app);
        Assert.Equal(
            HttpStatusCode.Accepted,
            await Send(
                page,
                Plain,
                request =>
                {
                    foreach (
                        var (name, value) in new[]
                        {
                            ("Cookie", "site_access=planted-1"),
                            ("Referer", "https://127.0.0.1/?key=planted-2"),
                            ("X-Visit-IP", "198.51.100.1"),
                            ("X-Visit-Account", "7"),
                            ("X-CSRF-Token", "planted-3"),
                            ("Authorization", "Bearer planted-4"),
                            (
                                "traceparent",
                                "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01"
                            ),
                        }
                    )
                        request.Headers.TryAddWithoutValidation(name, value);
                }
            )
        );
        var sent = await receiver.Next();
        Assert.EndsWith("""{"release":"older","kind":"error"}""", sent);
        Assert.Contains("X-Visit-IP: 203.0.113.0\r\n", sent);
        Assert.Contains("Firefox/140.0", sent);
        foreach (
            var never in new[]
            {
                "planted",
                "198.51.100.1",
                "203.0.113.77",
                "X-Visit-Account",
                "Cookie",
                "Referer",
                "Authorization",
                "traceparent",
            }
        )
            Assert.DoesNotContain(never, sent, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Device_details_pass_only_while_the_account_allows_them()
    {
        using var receiver = new Receiver();
        await using var app = await App(receiver.Url);
        using var page = Page(app);
        Assert.Equal(HttpStatusCode.Forbidden, await Send(page, Detailed));

        using var created = await page.PostAsJsonAsync(
            "api/v1/auth/register",
            new RegisterRequest("ada@example.test", Guid.NewGuid().ToString(), "Ada")
        );
        var account = (await created.Content.ReadFromJsonAsync<AuthResponse>())!;
        page.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            account.AccessToken
        );
        Assert.Equal(HttpStatusCode.Forbidden, await Send(page, Detailed));

        using (await page.PutAsJsonAsync("api/v1/me/diagnostics", new { share = true }))
            Assert.Equal(HttpStatusCode.Accepted, await Send(page, Detailed));
        var sent = await receiver.Next();
        Assert.Contains($"X-Visit-Account: {account.User.Id}\r\n", sent);
        Assert.DoesNotContain(account.AccessToken, sent);

        // a report without details is never linked to the account
        Assert.Equal(HttpStatusCode.Accepted, await Send(page, Plain));
        Assert.DoesNotContain("X-Visit-Account", await receiver.Next());

        using (await page.PutAsJsonAsync("api/v1/me/diagnostics", new { share = false }))
            Assert.Equal(HttpStatusCode.Forbidden, await Send(page, Detailed));
        Assert.True(receiver.Empty);
    }

    [Fact]
    public async Task Other_sites_test_records_and_oversized_bodies_are_refused()
    {
        using var receiver = new Receiver();
        await using var app = await App(receiver.Url);
        using var page = Page(app);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            await Send(page, Plain, r => r.Headers.Add("Origin", "https://elsewhere.example"))
        );
        Assert.Equal(
            HttpStatusCode.Forbidden,
            await Send(page, Plain, r => r.Headers.Add("Sec-Fetch-Site", "cross-site"))
        );
        Assert.Equal(
            HttpStatusCode.Forbidden,
            await Send(page, Plain, r => r.Headers.Add("X-Visit-Test", "1"))
        );
        Assert.Equal(
            HttpStatusCode.Forbidden,
            await Send(page, Plain, path: FaultReports.Path + "?key=planted")
        );
        Assert.Equal(
            HttpStatusCode.UnsupportedMediaType,
            await Send(
                page,
                Plain,
                r => r.Content = new StringContent(Plain, Encoding.UTF8, "text/plain")
            )
        );
        Assert.Equal(HttpStatusCode.BadRequest, await Send(page, "[]"));
        Assert.Equal(
            HttpStatusCode.BadRequest,
            await Send(page, """{"release":"r1","release":"planted"}""")
        );
        Assert.Equal(
            HttpStatusCode.RequestEntityTooLarge,
            await Send(page, $$"""{"note":"{{new string('x', FaultReports.PlainBytes)}}"}""")
        );
        Assert.Equal(
            HttpStatusCode.RequestEntityTooLarge,
            await Send(page, $$"""{"diagnostics":"{{new string('x', FaultReports.Bytes)}}"}""")
        );
        Assert.True(receiver.Empty);

        // twelve a minute for one address: eight of the refused ones above counted, the one
        // that is too large for any report was stopped before
        for (var i = 0; i < 4; i++)
            Assert.Equal(HttpStatusCode.Accepted, await Send(page, Plain));
        Assert.Equal(HttpStatusCode.TooManyRequests, await Send(page, Plain));
    }

    [Fact]
    public async Task Only_the_version_this_server_ships_is_passed_on_by_name()
    {
        var web = Directory.CreateTempSubdirectory("recall-web-");
        try
        {
            await File.WriteAllTextAsync(
                Path.Combine(web.FullName, "index.html"),
                """<script type="module" crossorigin src="/assets/index-Ab3_x-9Z.js"></script>"""
            );
            using var receiver = new Receiver();
            await using var app = await App(receiver.Url, web.FullName);
            using var page = Page(app);
            foreach (var (said, passed) in new[] { ("Ab3_x-9Z", "Ab3_x-9Z"), ("planted", "older") })
            {
                Assert.Equal(
                    HttpStatusCode.Accepted,
                    await Send(page, $$"""{"release":"{{said}}"}""")
                );
                Assert.EndsWith($$"""{"release":"{{passed}}"}""", await receiver.Next());
            }
        }
        finally
        {
            web.Delete(recursive: true);
        }
    }

    [Theory]
    [InlineData("silent", HttpStatusCode.Accepted)]
    [InlineData("gone", HttpStatusCode.Accepted)]
    [InlineData("none", HttpStatusCode.ServiceUnavailable)]
    public async Task A_receiver_that_is_down_costs_no_visitor_any_time(
        string state,
        HttpStatusCode expected
    )
    {
        using var silent = new Receiver(answers: false);
        await using var app = await App(
            state switch
            {
                "silent" => silent.Url,
                "gone" => "http://127.0.0.1:9",
                _ => null,
            }
        );
        using var page = Page(app);
        using (await page.GetAsync("health")) { }
        var clock = Stopwatch.StartNew();
        for (var i = 0; i < 6; i++)
        {
            Assert.Equal(expected, await Send(page, Plain));
            using var health = await page.GetAsync("health");
            Assert.Equal(HttpStatusCode.OK, health.StatusCode);
        }
        // one wait for the silent receiver alone would take three seconds
        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(2), $"{clock.ElapsedMilliseconds} ms");
    }

    [Theory]
    [InlineData("203.0.113.77", "203.0.113.0")]
    [InlineData("::ffff:203.0.113.77", "203.0.113.0")]
    [InlineData("2001:db8:1:2:3:4:5:6", "2001:db8:1::")]
    public void The_receiver_learns_only_the_network(string address, string sent) =>
        Assert.Equal(sent, ShortAddress.Of(IPAddress.Parse(address)));

    [Fact]
    public async Task The_traffic_watch_gets_kinds_and_numbers_never_the_address_of_a_page()
    {
        using var receiver = new Receiver();
        await using var app = await App(receiver.Url);
        using var page = Page(app);
        using (await page.GetAsync("api/v1/courses?search=planted-word")) { }
        var packet = await receiver.Packet();
        Assert.DoesNotContain("planted", packet);
        using var seen = JsonDocument.Parse(packet);
        Assert.Equal(
            ["accept", "dest", "ip", "mode", "platform", "route", "signedIn", "status", "ua"],
            seen.RootElement.EnumerateObject().Select(field => field.Name).Order()
        );
        Assert.Equal("search", seen.RootElement.GetProperty("route").GetString());
        Assert.Equal("203.0.113.0", seen.RootElement.GetProperty("ip").GetString());
        Assert.False(seen.RootElement.GetProperty("signedIn").GetBoolean());
    }

    [Theory]
    [InlineData("::1", "[::1]")]
    [InlineData("127.0.0.1", "localhost")] // the name can have both kinds of address
    public async Task The_traffic_watch_reaches_a_receiver_on_either_kind_of_address(
        string listens,
        string host
    )
    {
        var address = IPAddress.Parse(listens);
        if (address.AddressFamily == AddressFamily.InterNetworkV6 && !Socket.OSSupportsIPv6)
            return;
        using var udp = new UdpClient(new IPEndPoint(address, 0));
        var port = ((IPEndPoint)udp.Client.LocalEndPoint!).Port;
        await using var app = await App($"http://{host}:{port}");
        using var page = Page(app);
        using (await page.GetAsync("api/v1/courses?search=planted-word")) { }
        var packet = Encoding.UTF8.GetString(
            (await udp.ReceiveAsync().WaitAsync(TimeSpan.FromSeconds(10))).Buffer
        );
        using var seen = JsonDocument.Parse(packet);
        Assert.Equal("search", seen.RootElement.GetProperty("route").GetString());
    }
}
