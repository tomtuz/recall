using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Recall.Api.Data;

namespace Recall.Api.Migrations;

[DbContext(typeof(RecallDbContext))]
[Migration("20270101044000_PictureUsage")]
public class PictureUsage : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("""
            CREATE TABLE "PictureUsage" (
                "CardId" integer REFERENCES "Cards" ON DELETE CASCADE,
                "TopicId" integer NOT NULL,
                "MediaId" varchar(12) NOT NULL,
                PRIMARY KEY ("CardId", "MediaId")
            );
            CREATE INDEX "IX_PictureUsage_Topic" ON "PictureUsage" ("TopicId");
            INSERT INTO "PictureUsage"
            SELECT DISTINCT "Id", "TopicId", unnest(recall_picture_ids("Question","Answer","Hint"))
            FROM "Cards";

            CREATE FUNCTION recall_track_usage() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                IF TG_OP = 'UPDATE' THEN
                    DELETE FROM "PictureUsage" WHERE "CardId" = NEW."Id";
                END IF;
                INSERT INTO "PictureUsage"
                SELECT DISTINCT NEW."Id", NEW."TopicId",
                    unnest(recall_picture_ids(NEW."Question",NEW."Answer",NEW."Hint"));
                RETURN NEW;
            END $$;
            CREATE TRIGGER track_usage AFTER INSERT OR UPDATE OF "TopicId","Question","Answer","Hint"
                ON "Cards" FOR EACH ROW EXECUTE FUNCTION recall_track_usage();

            ALTER VIEW recall_used_pictures RENAME TO recall_used_pictures_original;
            CREATE VIEW recall_used_pictures AS
            SELECT DISTINCT k."OwnerId", m."Id"
            FROM "Courses" k
            JOIN "Topics" t ON t."CourseId" = k."Id"
            JOIN "PictureUsage" u ON u."TopicId" = t."Id"
            JOIN "Media" m ON m."Id" = u."MediaId"
            WHERE m."OwnerId" = k."OwnerId" OR EXISTS (
                SELECT FROM "PictureGrants" g WHERE g."MediaId" = m."Id"
                AND (g."UserId" = k."OwnerId" OR g."CourseId" = k."Id")
            );
            """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("""
            DROP VIEW recall_used_pictures;
            ALTER VIEW recall_used_pictures_original RENAME TO recall_used_pictures;
            DROP TRIGGER track_usage ON "Cards";
            DROP FUNCTION recall_track_usage();
            DROP TABLE "PictureUsage";
            """);
}
