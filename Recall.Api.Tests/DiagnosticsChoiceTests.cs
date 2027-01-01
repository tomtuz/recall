using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Recall.Api.Auth;
using Xunit;

namespace Recall.Api.Tests;

public class DiagnosticsChoiceTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private static string Key() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));

    private static async Task<HttpClient> Account(WebApplicationFactory<Program> app, string name)
    {
        var client = app.CreateClient(new() { BaseAddress = new Uri("https://127.0.0.1/api/v1/") });
        using var created = await client.PostAsJsonAsync(
            "auth/register",
            new RegisterRequest($"{name}@example.test", Guid.NewGuid().ToString(), name)
        );
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var token = (await created.Content.ReadFromJsonAsync<AuthResponse>())!.AccessToken;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static async Task<bool> Chosen(HttpClient client) =>
        JsonDocument
            .Parse(await client.GetStringAsync("library"))
            .RootElement.GetProperty("me")
            .GetProperty("shareDiagnostics")
            .GetBoolean();

    [Fact]
    public async Task Sharing_is_off_until_the_person_switches_it_on_and_only_for_that_person()
    {
        var database = await postgres.CreateDatabaseAsync();
        await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment("Production")
                .UseSetting("Jwt:Secret", Key())
                .UseSetting("Auth:TotpKey", Key())
                .UseSetting("ConnectionStrings:Default", database)
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting("Auth:SignUpOpen", "true")
        );
        using var ada = await Account(app, "ada");
        using var ben = await Account(app, "ben");
        Assert.False(await Chosen(ada));

        using var on = await ada.PutAsJsonAsync("me/diagnostics", new { share = true });
        Assert.Equal(HttpStatusCode.OK, on.StatusCode);
        Assert.True(await Chosen(ada));
        Assert.False(await Chosen(ben));

        // an empty or unclear answer changes nothing
        foreach (
            var body in new object[]
            {
                new { },
                new { share = "yes" },
                new { share = false, id = 1 },
            }
        )
        {
            using var refused = await ada.PutAsJsonAsync("me/diagnostics", body);
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        }
        Assert.True(await Chosen(ada));

        using var off = await ada.PutAsJsonAsync("me/diagnostics", new { share = false });
        Assert.Equal(HttpStatusCode.OK, off.StatusCode);
        Assert.False(await Chosen(ada));

        using var guest = app.CreateClient(
            new() { BaseAddress = new Uri("https://127.0.0.1/api/v1/") }
        );
        using var nobody = await guest.PutAsJsonAsync("me/diagnostics", new { share = true });
        Assert.Equal(HttpStatusCode.Unauthorized, nobody.StatusCode);
    }

    [Fact]
    public async Task Accounts_from_before_the_change_are_off_and_the_change_can_be_undone()
    {
        await using var db = PostgresCluster.Open(await postgres.CreateDatabaseAsync());
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync("20261231182229_PictureLookups");
        await db.Database.ExecuteSqlRawAsync(
            """
            INSERT INTO "Users" ("Email", "DisplayName", "Role", "PasswordHash", "CreatedAt", "TotpEnabled")
            VALUES ('old@example.test', 'Old', 'Contributor', 'x', now(), false)
            """
        );
        await migrator.MigrateAsync();
        Assert.False((await db.Users.AsNoTracking().SingleAsync()).ShareDiagnostics);
        Assert.False(db.Database.HasPendingModelChanges());
        await migrator.MigrateAsync("20261231182229_PictureLookups");
        Assert.Equal(
            1,
            await db
                .Database.SqlQueryRaw<int>("""SELECT count(*)::int AS "Value" FROM "Users" """)
                .SingleAsync()
        );
    }
}
