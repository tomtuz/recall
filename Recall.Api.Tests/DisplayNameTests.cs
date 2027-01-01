using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Recall.Api.Account;
using Recall.Api.Auth;
using Recall.Api.Common;
using Recall.Api.Data;
using Xunit;

namespace Recall.Api.Tests;

public class DisplayNameTests(PostgresCluster postgres) : IClassFixture<PostgresCluster>
{
    private const string Refusal = "Please choose another name.";

    [Theory]
    [InlineData("admin")]
    [InlineData("  ADMIN ")]
    [InlineData("A.d-m_i n!")]
    [InlineData("★ Admin ★")]
    [InlineData("Administrator")]
    [InlineData("Administratorius")]
    [InlineData("Recall.")]
    [InlineData("moderator")]
    [InlineData("Support")]
    [InlineData("\u0430dmin")] // Cyrillic a
    [InlineData("\u0410D\u041c\u0406N")] // Cyrillic capitals A, M, I
    [InlineData("\u0391d\u039c\u0399\u039d")] // Greek capitals A, M, I, N
    [InlineData("\u0405upp\u043ert")] // Cyrillic S, o
    [InlineData("\u00c1dm\u012fn")] // accents
    [InlineData("a\u0301dmin")] // an accent as a sign of its own
    [InlineData("\uff21\uff44\uff4d\uff49\uff4e")] // full width
    [InlineData("\U0001d400\U0001d41d\U0001d426\U0001d422\U0001d427")] // mathematical bold
    public void A_name_that_reads_as_the_site_itself_is_refused(string name) =>
        Assert.True(DisplayNames.Reserved(name));

    [Theory]
    [InlineData("Admir")]
    [InlineData("Adminas Petraitis")]
    [InlineData("Milda Moderator")]
    [InlineData("Recall Admin")]
    [InlineData("Žydrūnė Šilaitė")]
    [InlineData("Анна")]
    [InlineData("李")]
    [InlineData("★")]
    [InlineData("\ud800")] // half a character
    public void Any_other_name_is_allowed(string name) => Assert.False(DisplayNames.Reserved(name));

    [Fact]
    public async Task Sign_up_and_rename_refuse_it_but_an_unchanged_name_can_be_saved()
    {
        static string Key() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));
        var database = await postgres.CreateDatabaseAsync();
        await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment("Production")
                .UseSetting("Jwt:Secret", Key())
                .UseSetting("Auth:TotpKey", Key())
                .UseSetting("ConnectionStrings:Default", database)
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting("Auth:SignUpOpen", "true")
        );
        using var client = app.CreateClient(
            new() { BaseAddress = new Uri("https://127.0.0.1/api/v1/") }
        );
        Task<HttpResponseMessage> SignUp(string name) =>
            client.PostAsJsonAsync(
                "auth/register",
                new RegisterRequest("anna@example.test", Guid.NewGuid().ToString(), name)
            );

        using (var refused = await SignUp("Admin"))
            await AssertRefused(refused);
        using var created = await SignUp("Anna");
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var account = await created.Content.ReadFromJsonAsync<AuthResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            account!.AccessToken
        );

        using (var refused = await client.PatchAsJsonAsync("me", new { displayName = "a d m i n" }))
            await AssertRefused(refused);
        Assert.Equal("Anna", (await client.GetFromJsonAsync<ProfileDto>("me"))!.DisplayName);

        using (var scope = app.Services.CreateScope())
            await scope
                .ServiceProvider.GetRequiredService<RecallDbContext>()
                .Users.Where(u => u.Id == account.User.Id)
                .ExecuteUpdateAsync(user => user.SetProperty(u => u.DisplayName, "Admin"));
        using var same = await client.PatchAsJsonAsync(
            "me",
            new { displayName = " Admin ", icon = "owl" }
        );
        Assert.Equal(HttpStatusCode.OK, same.StatusCode);
        Assert.Equal("owl", (await same.Content.ReadFromJsonAsync<ProfileDto>())!.Icon);
        using (var refused = await client.PatchAsJsonAsync("me", new { displayName = "ADMIN" }))
            await AssertRefused(refused);
        using var renamed = await client.PatchAsJsonAsync(
            "me",
            new { displayName = "Adminas Petraitis" }
        );
        Assert.Equal(HttpStatusCode.OK, renamed.StatusCode);
    }

    private static async Task AssertRefused(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<ErrorResponse>();
        Assert.Equal(Refusal, Assert.Single(body!.Errors).Message);
    }
}
