using Microsoft.EntityFrameworkCore;
using Recall.Api.Auth;

namespace Recall.Api.Data;

public static class DatabaseSetup
{
    public static IServiceCollection AddRecallDatabase(
        this IServiceCollection services,
        IConfiguration config
    ) =>
        services.AddDbContext<RecallDbContext>(options =>
            options.UseNpgsql(config.GetConnectionString("Default"))
        );

    /// <summary>Brings the database up to this version at every start, in Production too: back it up before an
    /// update. Demo accounts are only seeded in Development, never into a production database.</summary>
    public static async Task MigrateAndSeedAsync(this WebApplication app)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<RecallDbContext>();
        var vault = scope.ServiceProvider.GetRequiredService<TotpVault>();
        db.Database.Migrate();
        await vault.UpgradeAsync(db);
        if (app.Environment.IsDevelopment())
            await DbSeed.EnsureSeededAsync(db);
        // Opt-in, so the tests keep the plain demo data.
        if (app.Environment.IsDevelopment() && app.Configuration.GetValue<bool>("Seed:StudyDeck"))
            await DbSeed.EnsureStudyDeckAsync(
                db,
                app.Configuration["Seed:StudyDeckOwner"] ?? "learner@recall.local"
            );
    }

    /// <summary>Liveness + database check for the cloud host and deploy scripts; not part of
    /// the REST contract.</summary>
    public static void MapHealthCheck(this WebApplication app) =>
        app.MapGet(
                "/health",
                async (RecallDbContext db) =>
                    await db.Database.CanConnectAsync()
                        ? Results.Ok(new { status = "ok" })
                        : Results.Json(
                            new { status = "database unavailable" },
                            statusCode: StatusCodes.Status503ServiceUnavailable
                        )
            )
            .ExcludeFromDescription();
}
