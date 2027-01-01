using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Recall.Api.Data;

namespace Recall.Api.Migrations;

[DbContext(typeof(RecallDbContext))]
[Migration("20270101020000_PictureReservations")]
public class PictureReservations : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            CREATE TABLE "PictureReservations" (
                "UserId" integer REFERENCES "Users" ON DELETE CASCADE,
                "MediaId" varchar(12) REFERENCES "Media" ON DELETE CASCADE,
                "Expires" timestamptz NOT NULL,
                PRIMARY KEY ("UserId", "MediaId")
            );
            CREATE VIEW recall_used_pictures AS
            SELECT DISTINCT k."OwnerId", m."Id"
            FROM "Courses" k
            JOIN "Topics" t ON t."CourseId" = k."Id"
            JOIN "Cards" c ON c."TopicId" = t."Id"
            CROSS JOIN LATERAL unnest(recall_picture_ids(c."Question", c."Answer", c."Hint")) r(id)
            JOIN "Media" m ON m."Id" = r.id
            WHERE m."OwnerId" = k."OwnerId" OR EXISTS (
                SELECT FROM "PictureGrants" g WHERE g."MediaId" = m."Id"
                AND (g."UserId" = k."OwnerId" OR g."CourseId" = k."Id")
            );
            INSERT INTO "PictureReservations"
            SELECT u, id, now() + interval '1 day' FROM (
                SELECT "OwnerId" u, "Id" id FROM "Media"
                UNION SELECT "UserId", "MediaId" FROM "PictureGrants" WHERE "UserId" IS NOT NULL
                EXCEPT SELECT * FROM recall_used_pictures
            ) existing;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("""
            DROP VIEW recall_used_pictures;
            DROP TABLE "PictureReservations";
            """);
}
