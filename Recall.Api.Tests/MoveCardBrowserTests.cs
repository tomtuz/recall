using System.Diagnostics;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Recall.Api.Tests;

[CollectionDefinition("Card move browser", DisableParallelization = true)]
public sealed class CardMoveBrowserCollection;

[Collection("Card move browser")]
public class MoveCardBrowserTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    [BrowserFact]
    public async Task Menu_and_editor_keep_the_open_study_card_and_progress()
    {
        var root = Environment.GetEnvironmentVariable("RECALL_REGISTRATION_ROOT")!;
        var connection = await postgres.CreateDatabaseAsync();
        await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment("Production")
                .UseWebRoot(Path.Combine(root, "wwwroot"))
                .UseSetting(
                    "Jwt:Secret",
                    Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
                )
                .UseSetting(
                    "Auth:TotpKey",
                    Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
                )
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting("Auth:SignUpOpen", "true")
                .UseSetting("ConnectionStrings:Default", connection)
        );
        app.UseKestrel(0);
        using var client = app.CreateClient();
        var url = client.BaseAddress!;
        Assert.True(url.IsLoopback && url.Port > 0);
        var start = new ProcessStartInfo("node")
        {
            ArgumentList =
            {
                Path.Combine(root, "..", "..", "tests", "api", "move-card.mjs"),
                url.AbsoluteUri,
            },
            WorkingDirectory = root,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
        };
        start.Environment.Remove("DEBUG");
        start.Environment.Remove("PWDEBUG");
        using var process = Process.Start(start)!;
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(100));
        var progress = process.StandardOutput.ReadToEndAsync(limit.Token);
        await process.WaitForExitAsync(limit.Token);
        Assert.True(process.ExitCode == 0, await progress);
        await using var db = PostgresCluster.Open(connection);
        var card = await db.Cards.Include(c => c.Topic).SingleAsync();
        Assert.Equal("Starting topic", card.Topic.Title);
        Assert.Equal("New answer", card.Answer);
        Assert.Equal(1, card.Reps);
        Assert.Equal(card.Id, (await db.ReviewReceipts.SingleAsync()).CardId);
    }

    private sealed class BrowserFactAttribute : FactAttribute
    {
        public BrowserFactAttribute()
        {
            if (
                string.IsNullOrEmpty(Environment.GetEnvironmentVariable("RECALL_REGISTRATION_ROOT"))
            )
                Skip =
                    "Run node tests/api/run-registration.mjs --all with Chromium and a built website.";
        }
    }
}
