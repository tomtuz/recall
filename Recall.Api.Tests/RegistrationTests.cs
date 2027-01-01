using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Auth;
using Recall.Api.Common;
using Recall.Api.Library;
using Xunit;

namespace Recall.Api.Tests;

public class RegistrationTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private static WebApplicationFactory<Program> CreateApp(
        string connection,
        string? webRoot = null,
        bool signUpOpen = true
    ) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
        {
            host.UseSetting("ConnectionStrings:Default", connection)
                .UseSetting(
                    "Jwt:Secret",
                    Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
                )
                .UseSetting("Auth:CookieSecure", "false")
                .UseSetting("Auth:SignUpOpen", signUpOpen ? "true" : "false")
                .UseSetting("Seed:StudyDeck", "false");
            if (webRoot != null)
                host.UseWebRoot(webRoot);
        });

    [Fact]
    public async Task Registration_validates_and_rejects_case_insensitive_duplicates()
    {
        var connection = await postgres.CreateDatabaseAsync();
        await using var app = CreateApp(connection);
        using var client = app.CreateClient();
        const string path = "/api/v1/auth/register";
        var email = $"user-{Guid.NewGuid():N}@example.test";
        var form = new RegisterRequest(email, Guid.NewGuid().ToString(), "Test Reader");
        using var invalid = await client.PostAsJsonAsync(path, form with { Email = "invalid" });
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        using var created = await client.PostAsJsonAsync(
            path,
            form with
            {
                Email = email.ToUpperInvariant(),
            }
        );
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        using var duplicate = await client.PostAsJsonAsync(path, form);
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
        await using var db = PostgresCluster.Open(connection);
        var user = await db.Users.SingleAsync(u => u.Email.ToLower() == email);
        Assert.Equal(email, user.Email);
        Assert.Equal("Contributor", user.Role);
    }

    [Theory]
    [InlineData("Production", false)]
    [InlineData("Development", true)]
    public async Task Only_development_opens_sign_up_without_being_told(
        string environment,
        bool open
    )
    {
        await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment(environment)
                .UseSetting(
                    "Auth:TotpKey",
                    Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
                )
                .UseSetting(
                    "ConnectionStrings:Default",
                    postgres.CreateDatabaseAsync().GetAwaiter().GetResult()
                )
                .UseSetting(
                    "Jwt:Secret",
                    Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
                )
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting("Seed:StudyDeck", "false")
        );
        using var client = app.CreateClient();
        Assert.Equal(
            open,
            (await client.GetFromJsonAsync<LibraryDto>("/api/v1/library"))!.SignUpOpen
        );
    }

    [Fact]
    public async Task Closed_sign_up_refuses_new_accounts_and_still_signs_people_in()
    {
        var connection = await postgres.CreateDatabaseAsync();
        var form = new RegisterRequest(
            "reader@example.test",
            Guid.NewGuid().ToString(),
            "Test Reader"
        );
        const string path = "/api/v1/auth/register";
        await using (var open = CreateApp(connection))
        {
            using var client = open.CreateClient();
            Assert.True((await client.GetFromJsonAsync<LibraryDto>("/api/v1/library"))!.SignUpOpen);
            using var created = await client.PostAsJsonAsync(path, form);
            Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        }

        await using var closed = CreateApp(connection, signUpOpen: false);
        using var visitor = closed.CreateClient();
        Assert.False((await visitor.GetFromJsonAsync<LibraryDto>("/api/v1/library"))!.SignUpOpen);
        await using var db = PostgresCluster.Open(connection);
        var before = await db.Users.CountAsync();
        // The same answer for a new address and a taken one: nothing about accounts leaks.
        foreach (var email in new[] { "new@example.test", form.Email })
        {
            using var refused = await visitor.PostAsJsonAsync(path, form with { Email = email });
            Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
            var error = await refused.Content.ReadFromJsonAsync<ErrorResponse>();
            Assert.Equal("SIGN_UP_CLOSED", error!.Errors[0].Code);
        }
        Assert.Equal(before, await db.Users.CountAsync());
        using var login = await visitor.PostAsJsonAsync(
            "/api/v1/auth/login",
            new LoginRequest(form.Email, form.Password)
        );
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
    }

    [BrowserFact]
    public async Task Browser_registers_reloads_signs_out_and_signs_back_in()
    {
        var root = Environment.GetEnvironmentVariable("RECALL_REGISTRATION_ROOT")!;
        var connection = await postgres.CreateDatabaseAsync();
        await using var app = CreateApp(connection, Path.Combine(root, "wwwroot"));
        app.UseKestrel(0);
        using var client = app.CreateClient();
        var address = client.BaseAddress!;
        Assert.True(address.IsLoopback && address.Port > 0);
        var email = $"browser-{Guid.NewGuid():N}@example.test";
        var start = new ProcessStartInfo("node")
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            ArgumentList =
            {
                Path.Combine(root, "..", "..", "tests", "api", "registration.mjs"),
                address.AbsoluteUri,
                email,
            },
            WorkingDirectory = root,
        };
        start.Environment.Remove("DEBUG");
        start.Environment.Remove("PWDEBUG");
        using var browser = Process.Start(start)!;
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(55));
        var progress = browser.StandardOutput.ReadToEndAsync(timeout.Token);
        await browser.WaitForExitAsync(timeout.Token);
        Assert.True(browser.ExitCode == 0, await progress);
        await using var db = PostgresCluster.Open(connection);
        var user = await db.Users.SingleAsync(u => u.Email == email);
        Assert.Equal("Test Reader", user.DisplayName);
        Assert.Equal("Contributor", user.Role);
    }

    private sealed class BrowserFactAttribute : FactAttribute
    {
        public BrowserFactAttribute()
        {
            if (
                string.IsNullOrEmpty(Environment.GetEnvironmentVariable("RECALL_REGISTRATION_ROOT"))
            )
                Skip =
                    "Run npm --prefix tests/api run test:registration to build the SPA and enable Chromium.";
        }
    }
}
