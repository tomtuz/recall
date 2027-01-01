using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Recall.Api.Migrations;

public partial class PictureGrants : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<byte[]>(name: "SourceHash", table: "Media", type: "bytea", nullable: true);
        migrationBuilder.CreateTable(
            name: "PictureGrants",
            columns: table => new
            {
                Id = table.Column<int>(nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                MediaId = table.Column<string>(type: "character varying(12)", maxLength: 12, nullable: false),
                CourseId = table.Column<int>(nullable: true),
                UserId = table.Column<int>(nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_PictureGrants", g => g.Id);
                table.ForeignKey("FK_PictureGrants_Media_MediaId", g => g.MediaId, "Media", "Id", onDelete: ReferentialAction.Cascade);
                table.ForeignKey("FK_PictureGrants_Users_UserId", g => g.UserId, "Users", "Id", onDelete: ReferentialAction.Cascade);
                table.ForeignKey("FK_PictureGrants_Courses_CourseId", g => g.CourseId, "Courses", "Id", onDelete: ReferentialAction.Cascade);
                table.CheckConstraint("CK_PictureGrants_Scope", """("UserId" IS NULL) <> ("CourseId" IS NULL)""");
            });
        foreach (var column in new[] { "UserId", "CourseId" })
        {
            migrationBuilder.CreateIndex($"IX_PictureGrants_{column}", "PictureGrants", column);
            migrationBuilder.CreateIndex($"IX_PictureGrants_MediaId_{column}", "PictureGrants", ["MediaId", column], unique: true);
        }

        // Only a reference still public in the original uploader's course proves a legacy copy can use it.
        migrationBuilder.Sql("""
            WITH refs AS (
                SELECT DISTINCT t."CourseId", (regexp_matches(v.body, 'media/([0-9a-f]{12})\.webp', 'g'))[1] AS media
                FROM "Cards" c JOIN "Topics" t ON t."Id" = c."TopicId"
                CROSS JOIN LATERAL (VALUES (c."Question"),(c."Answer"),(c."Hint")) v(body)
            )
            INSERT INTO "PictureGrants" ("CourseId", "MediaId")
            SELECT child."Id", r.media FROM "Courses" child
            JOIN "Courses" parent ON parent."Id" = child."CopiedFromId" AND parent."Visibility" = 1
            JOIN refs r ON r."CourseId" = parent."Id"
            JOIN refs dest ON dest."CourseId" = child."Id" AND dest.media = r.media
            JOIN "Media" m ON m."Id" = r.media AND m."OwnerId" = parent."OwnerId";
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable("PictureGrants");
        migrationBuilder.DropColumn("SourceHash", "Media");
    }
}
