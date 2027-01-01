using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Recall.Api.Data;

namespace Recall.Api.Migrations;

[DbContext(typeof(RecallDbContext))]
[Migration("20270101040000_PictureRecovery")]
public class PictureRecovery : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("""
            CREATE TABLE "UnusedPictures" (
                "Id" varchar(12) PRIMARY KEY REFERENCES "Media" ON DELETE CASCADE,
                "Since" timestamptz NOT NULL DEFAULT clock_timestamp()
            );
            CREATE FUNCTION recall_keep_picture() RETURNS trigger LANGUAGE plpgsql AS $$
            DECLARE body text;
            BEGIN
                CASE TG_TABLE_NAME
                    WHEN 'Cards' THEN body := concat(NEW."Question", NEW."Answer", NEW."Hint", NEW."Tags");
                    WHEN 'Topics' THEN body := concat(NEW."Title", NEW."Summary");
                    WHEN 'Courses' THEN body := concat(NEW."Title", NEW."Description");
                END CASE;
                IF strpos(body, 'media/') > 0 THEN
                    PERFORM pg_advisory_xact_lock_shared(824011);
                    DELETE FROM "UnusedPictures" WHERE strpos(body, 'media/' || "Id") > 0;
                END IF;
                RETURN NEW;
            END $$;
            CREATE TRIGGER keep_picture AFTER INSERT OR UPDATE OF "Question","Answer","Hint","Tags"
                ON "Cards" FOR EACH ROW EXECUTE FUNCTION recall_keep_picture();
            CREATE TRIGGER keep_picture AFTER INSERT OR UPDATE OF "Title","Summary"
                ON "Topics" FOR EACH ROW EXECUTE FUNCTION recall_keep_picture();
            CREATE TRIGGER keep_picture AFTER INSERT OR UPDATE OF "Title","Description"
                ON "Courses" FOR EACH ROW EXECUTE FUNCTION recall_keep_picture();
            CREATE VIEW recall_picture_mentions AS
            SELECT DISTINCT hit[1] AS id FROM (
                SELECT concat("Question","Answer","Hint","Tags") body FROM "Cards"
                UNION ALL SELECT concat("Title","Summary") FROM "Topics"
                UNION ALL SELECT concat("Title","Description") FROM "Courses"
            ) fields CROSS JOIN LATERAL regexp_matches(body COLLATE "C", 'media/([a-f0-9]{12})', 'g') hit
            WHERE strpos(body, 'media/') > 0;
            """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("""
            DROP VIEW recall_picture_mentions;
            DROP TRIGGER keep_picture ON "Cards";
            DROP TRIGGER keep_picture ON "Topics";
            DROP TRIGGER keep_picture ON "Courses";
            DROP FUNCTION recall_keep_picture();
            DROP TABLE "UnusedPictures";
            """);
}
