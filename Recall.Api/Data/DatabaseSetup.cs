using Microsoft.EntityFrameworkCore;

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

    /// <summary>
    /// Apply migrations and seed demo data on startup (dev convenience).
    /// Demo accounts are only seeded in Development — never with a production DB.
    /// </summary>
    public static void MigrateAndSeed(this WebApplication app)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<RecallDbContext>();
        db.Database.Migrate();
        if (app.Environment.IsDevelopment())
            DbSeed.EnsureSeeded(db);
    }

    /// <summary>
    /// Liveness + database check for the cloud host and deploy scripts; not part of the REST contract.
    /// </summary>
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
