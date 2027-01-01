using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Recall.Api.Auth;
using Recall.Api.Data;

namespace Recall.Api.Tests;

/// <summary>A class that signed up at home: accounts put straight into the database with one slow
/// password hash for all. For tests about what comes after signing up.</summary>
internal static class SchoolClass
{
    public static readonly string Password = Guid.NewGuid().ToString();
    private static readonly Lazy<string> Hash = new(() => new PasswordHasher().Hash(Password));

    public sealed record Learner(string Email, string AccessToken, string RefreshToken);

    public static async Task<Learner[]> AddAsync(WebApplicationFactory<Program> app, int count)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<RecallDbContext>();
        var sessions = scope.ServiceProvider.GetRequiredService<LoginSessions>();
        var jwt = scope.ServiceProvider.GetRequiredService<JwtTokenService>();
        var learners = new Learner[count];
        for (var i = 0; i < count; i++)
        {
            var user = new AppUser
            {
                Email = $"{Guid.NewGuid():N}@example.test",
                DisplayName = "Learner",
                PasswordHash = Hash.Value,
                CreatedAt = DateTime.UtcNow,
            };
            db.Users.Add(user);
            await db.SaveChangesAsync();
            var (refresh, session) = await sessions.IssueAsync(user, "Test", default);
            var access = jwt.CreateAccessToken(user, session, DateTime.UtcNow);
            learners[i] = new(user.Email, access, refresh);
        }
        return learners;
    }
}
