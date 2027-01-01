using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Recall.Api.Auth;
using Recall.Api.Common;
using Xunit;

namespace Recall.Api.Tests;

public class ProxyHeadersTests
{
    private static async Task<HttpContext> Through(string? forwardedFor, string? proto)
    {
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse("100.100.0.12");
        context.Request.Scheme = "http";
        if (forwardedFor is not null)
            context.Request.Headers["X-Forwarded-For"] = forwardedFor;
        if (proto is not null)
            context.Request.Headers["X-Forwarded-Proto"] = proto;
        var middleware = new ForwardedHeadersMiddleware(
            _ => Task.CompletedTask,
            NullLoggerFactory.Instance,
            Options.Create(ProxyHeaders.Options())
        );
        await middleware.Invoke(context);
        return context;
    }

    [Fact]
    public async Task Client_address_and_scheme_come_from_the_proxy()
    {
        var context = await Through("203.0.113.7", "https");
        Assert.Equal("203.0.113.7", context.Connection.RemoteIpAddress!.ToString());
        Assert.Equal("https", context.Request.Scheme);
    }

    [Fact]
    public async Task Forged_entries_before_the_proxy_entry_are_ignored()
    {
        var context = await Through("1.2.3.4, 5.6.7.8, 203.0.113.7", "https");
        Assert.Equal("203.0.113.7", context.Connection.RemoteIpAddress!.ToString());
    }

    [Fact]
    public async Task Missing_headers_keep_the_connection_values()
    {
        var context = await Through(null, null);
        Assert.Equal("100.100.0.12", context.Connection.RemoteIpAddress!.ToString());
        Assert.Equal("http", context.Request.Scheme);
    }
}

public class AuthOriginGateTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private static string Key() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));

    private async Task<WebApplicationFactory<Program>> SiteAsync(bool trustProxy)
    {
        var db = await postgres.CreateDatabaseAsync();
        return new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment("Production")
                .UseSetting("ConnectionStrings:Default", db)
                .UseSetting("Jwt:Secret", Key())
                .UseSetting("Auth:TotpKey", Key())
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting(ProxyHeaders.Setting, trustProxy ? "true" : "false")
                .UseSetting("Seed:StudyDeck", "false")
        );
    }

    private static async Task<HttpStatusCode> LoginFromAsync(
        HttpClient client,
        string origin,
        string? forwardedProto = null
    )
    {
        using var req = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/login")
        {
            Content = JsonContent.Create(new LoginRequest("nobody@example.test", "WrongPass123!")),
        };
        req.Headers.Add("Origin", origin);
        if (forwardedProto is not null)
            req.Headers.Add("X-Forwarded-Proto", forwardedProto);
        using var res = await client.SendAsync(req);
        return res.StatusCode;
    }

    [Fact]
    public async Task Origin_gate_uses_request_scheme_and_respects_TrustForwardedHeaders()
    {
        await using (var untrusted = await SiteAsync(trustProxy: false))
        {
            using var client = untrusted.CreateClient(
                new() { BaseAddress = new Uri("http://127.0.0.1/") }
            );
            // Forged X-Forwarded-Proto must neither allow https nor break plain http.
            Assert.Equal(
                HttpStatusCode.Forbidden,
                await LoginFromAsync(client, "https://127.0.0.1", "https")
            );
            Assert.Equal(
                HttpStatusCode.Unauthorized,
                await LoginFromAsync(client, "http://127.0.0.1", "https")
            );
        }

        await using (var trusted = await SiteAsync(trustProxy: true))
        {
            using var client = trusted.CreateClient(
                new() { BaseAddress = new Uri("http://127.0.0.1/") }
            );
            // Proxy appended "https" after a forged "http" prefix: ForwardLimit=1 takes "https".
            Assert.Equal(
                HttpStatusCode.Unauthorized,
                await LoginFromAsync(client, "https://127.0.0.1", "http, https")
            );
            Assert.Equal(
                HttpStatusCode.Forbidden,
                await LoginFromAsync(client, "http://127.0.0.1", "http, https")
            );
        }
    }
}
