using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization.Metadata;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Recall.Api.Courses;

/// <summary>Course codes: random, unique and made only here. Nobody can choose or change
/// one.</summary>
public static class CourseCodes
{
    /// <summary>Capital letters and digits without the look-alikes 0/O and 1/I/L.</summary>
    public const string Alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    public const int Length = 8;
    public const string UniqueIndex = "IX_Courses_Code";
    private const int MaxTries = 5;

    public static string Draw() => RandomNumberGenerator.GetString(Alphabet, Length);

    /// <summary>Saves the pending changes and gives every new course its code. The unique index
    /// decides whether a code is free; when it is taken, new ones are drawn.</summary>
    public static async Task SaveNewAsync(
        RecallDbContext db,
        Func<string>? draw = null,
        CancellationToken ct = default
    )
    {
        draw ??= Draw;
        for (var attempt = 1; ; attempt++)
        {
            foreach (
                var entry in db
                    .ChangeTracker.Entries<Course>()
                    .Where(e => e.State == EntityState.Added)
            )
                entry.Entity.Code = draw();
            try
            {
                await db.SaveChangesAsync(ct);
                return;
            }
            catch (DbUpdateException ex)
                when (ex.InnerException
                        is PostgresException { SqlState: "23505", ConstraintName: UniqueIndex }
                )
            {
                if (attempt == MaxTries)
                    throw new InvalidOperationException(
                        $"No free course code in {MaxTries} tries.",
                        ex
                    );
            }
        }
    }

    /// <summary>JSON contract: a "code" in a course request is accepted and dropped, whatever its type.
    /// Any other unknown property is still refused.</summary>
    public static void IgnoreInRequests(JsonTypeInfo type)
    {
        if (type.Type != typeof(CourseCreateRequest) && type.Type != typeof(CourseUpdateRequest))
            return;
        var code = type.CreateJsonPropertyInfo(typeof(JsonElement?), "code");
        code.Set = static (_, _) => { };
        type.Properties.Add(code);
    }
}
