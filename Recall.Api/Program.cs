using Recall.Api.Auth;
using Recall.Api.Common;
using Recall.Api.Faults;
using Recall.Api.Recovery;
using Recall.Api.Swagger;

var exportOpenApi = SwaggerExport.IsRequested(args);
var consoleLink = args is ["--password-link"];
var builder = WebApplication.CreateBuilder(exportOpenApi || consoleLink ? [] : args);
if (consoleLink)
    builder.Logging.ClearProviders();
var auth = builder.ReadAuthSettings(exportOpenApi);

builder.Services.AddRecallDatabase(builder.Configuration);
builder.Services.AddHostedService<Recall.Api.Pictures.PictureCleanup>();
builder.Services.AddRecallAuth(auth);
builder.Services.AddScoped<PasswordLinks>();
builder.Services.AddSingleton(TimeProvider.System);
if (!exportOpenApi && !consoleLink)
    builder.Services.AddHostedService<PasswordLinkCleanup>();
builder.Services.AddRecallRateLimits(builder.Configuration, auth.RateLimited);
builder.Services.AddSpaCors(auth.AllowedOrigins);
builder.Services.AddSingleton<FaultReports>();
builder.Services.AddHostedService(services => services.GetRequiredService<FaultReports>());
builder.Services.AddRecallControllers();
builder.Services.AddRecallSwagger();
if (exportOpenApi)
    builder.Services.UseEphemeralKeys();

var app = builder.Build();
if (consoleLink)
{
    await using var scope = app.Services.CreateAsyncScope();
    Environment.ExitCode = await scope
        .ServiceProvider.GetRequiredService<PasswordLinks>()
        .ConsoleAsync();
    return;
}

// The order matters. First the real client address and scheme: rate limits, login throttle and
// origin gate need them. Errors are wrapped before anything can fail, the auth checks run last.
app.UseTrustedProxyHeaders();
app.UseVisitWatch();
app.UseSafetyHeaders();
app.UseExceptionEnvelope();
app.UseBodilessErrorEnvelope();
app.UseBearerChallenge();
app.UseCors(BrowserSecurity.SpaCorsPolicy);
app.UseUtf8JsonBodies();
app.UseRateLimiter();
app.Use(InputLimits.Check);
app.UseAuthentication();
if (auth.RateLimited)
    app.Use(app.Services.GetRequiredService<AccountLimits>().Check);
app.UseAuthorization();
app.UseAuthOriginGate(auth.AllowedOrigins);

if (!exportOpenApi)
    await app.MigrateAndSeedAsync();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.MapRecallControllers();
app.MapHealthCheck();

// Single-origin deployment: wwwroot carries the React build when present; in development the
// Vite server serves the SPA. The SPA is a hash router (#/...), so no fallback route is needed:
// unknown API paths get a JSON 404 (UseBodilessErrorEnvelope), never HTML.
app.UseDefaultFiles();
app.UseStaticFiles(
    new StaticFileOptions
    {
        ContentTypeProvider = SafetyHeaders.FileTypes,
        OnPrepareResponse = SafetyHeaders.CacheTime,
    }
);

if (exportOpenApi)
    await SwaggerExport.WriteAsync(app, args[1]);
else
    app.Run();
