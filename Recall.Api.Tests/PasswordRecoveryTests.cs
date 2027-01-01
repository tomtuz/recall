using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Recall.Api.Auth;
using Recall.Api.Courses;
using Recall.Api.Data;
using Xunit;

namespace Recall.Api.Tests;

public sealed partial class PasswordRecoveryTests(PostgresCluster postgres)
    : IClassFixture<PostgresCluster>,
        IAsyncLifetime
{
    private const string Email = "reader@example.com";
    private readonly string oldPassword = Guid.NewGuid().ToString();
    private readonly string password = Guid.NewGuid().ToString();
    private readonly TestClock clock = new();
    private readonly string totpKey = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
    private readonly LogProbe logs = new();
    private string connection = null!;
    private WebApplicationFactory<Program> app = null!;
    private HttpClient client = null!;
    private RecallDbContext db = null!;
    private int userId;

    public async Task InitializeAsync()
    {
        connection = await postgres.CreateSchemaAsync();
        db = PostgresCluster.Open(connection);
    }

    public async Task DisposeAsync()
    {
        client?.Dispose();
        if (app != null)
            await app.DisposeAsync();
        await db.DisposeAsync();
    }

    private async Task Start(string? secret = null)
    {
        await db.Database.MigrateAsync();
        var user = new AppUser
        {
            Email = Email,
            DisplayName = "Reader",
            PasswordHash = new PasswordHasher().Hash(oldPassword),
            CreatedAt = DateTime.UtcNow,
            TotpEnabled = secret != null,
            TotpSecret = secret,
        };
        db.Users.Add(user);
        db.Courses.Add(
            new Course
            {
                Owner = user,
                Title = "Existing course",
                Code = "TEST01",
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow,
            }
        );
        await db.SaveChangesAsync();
        userId = user.Id;
        db.ChangeTracker.Clear();
        app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
        {
            host.UseEnvironment("Testing")
                .UseSetting("Auth:TotpKey", totpKey)
                .UseSetting("ConnectionStrings:Default", connection)
                .UseSetting(
                    "Jwt:Secret",
                    Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
                )
                .UseSetting("Auth:CookieSecure", "true")
                .UseSetting("Auth:SignUpOpen", "false")
                .UseSetting("Seed:StudyDeck", "false")
                .ConfigureLogging(builder => builder.ClearProviders().AddProvider(logs))
                .ConfigureServices(services => services.AddSingleton<TimeProvider>(clock));
        });
        client = app.CreateClient(
            new WebApplicationFactoryClientOptions
            {
                BaseAddress = new Uri("https://127.0.0.1/"),
                HandleCookies = false,
            }
        );
    }

    private Task<HttpResponseMessage> Login(string value, string? code = null) =>
        client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(Email, value, code));

    private async Task AuthorizeExisting()
    {
        using var login = await Login(oldPassword);
        var session = await login
            .EnsureSuccessStatusCode()
            .Content.ReadFromJsonAsync<AuthResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            session!.AccessToken
        );
    }

    private sealed class TestClock : TimeProvider
    {
        private DateTimeOffset now = DateTimeOffset.UnixEpoch;

        public override DateTimeOffset GetUtcNow() => now;

        public void Advance(TimeSpan by) => now += by;
    }

    private sealed class LogProbe : ILoggerProvider, ILogger
    {
        public volatile bool Leaked;
        public string? ErrorType { get; private set; }

        public ILogger CreateLogger(string categoryName) => this;

        public bool IsEnabled(LogLevel logLevel) => true;

        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public void Dispose() { }

        public void Log<TState>(
            LogLevel level,
            EventId id,
            TState state,
            Exception? error,
            Func<TState, Exception?, string> format
        )
        {
            if (error != null)
                ErrorType = error.GetBaseException().GetType().Name;
            if (
                Regex.IsMatch(
                    format(state, error) + error,
                    @"#token=|[0-9A-F]{64}|handout\.example|Handout Reader"
                )
            )
                Leaked = true;
        }
    }
}
