using Recall.Api.Auth;
using Recall.Api.Common;
using Recall.Api.Data;
using Recall.Api.Swagger;

var exportOpenApi = SwaggerExport.IsRequested(args);
var builder = WebApplication.CreateBuilder(exportOpenApi ? [] : args);
var auth = builder.ReadAuthSettings(exportOpenApi);

builder.Services.AddRecallDatabase(builder.Configuration);
builder.Services.AddRecallAuth(auth);
builder.Services.AddAuthRateLimiter(builder.Configuration);
builder.Services.AddSpaCors(auth.AllowedOrigins);
builder.Services.AddRecallControllers();
builder.Services.AddRecallSwagger();
if (exportOpenApi)
    builder.Services.UseEphemeralDataProtection();

var app = builder.Build();

// Middleware order matters: errors are wrapped first, the auth checks run last.
app.UseNoSniff();
app.UseExceptionEnvelope();
app.UseBodilessErrorEnvelope();
app.UseCors(BrowserSecurity.SpaCorsPolicy);
app.UseUtf8JsonBodies();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.UseBearerChallenge();
app.UseAuthOriginGate(auth.AllowedOrigins);

if (!exportOpenApi)
    app.MigrateAndSeed();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.MapControllers();
app.MapHealthCheck();

if (exportOpenApi)
    await SwaggerExport.WriteAsync(app, args[1]);
else
    app.Run();
