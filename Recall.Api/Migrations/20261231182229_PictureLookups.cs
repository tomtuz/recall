using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Recall.Api.Migrations;

public partial class PictureLookups : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateIndex("IX_RefreshTokens_FamilyId", "RefreshTokens", "FamilyId");
        // The newline keeps a path split over two fields from granting access. The pattern
        // matches PictureAccess.References, including literal paths outside Markdown links.
        migrationBuilder.Sql("""
            CREATE FUNCTION recall_picture_ids(text, text, text) RETURNS text[]
            LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
                SELECT ARRAY(
                    SELECT m[1] FROM regexp_matches(
                        ($1 || E'\n' || $2 || E'\n' || coalesce($3, '')) COLLATE "C",
                        'media/([a-f0-9]{12})[.]webp', 'g') AS m
                )
            $$;
            CREATE INDEX "IX_Cards_PictureIds" ON "Cards" USING gin
                (recall_picture_ids("Question", "Answer", "Hint"));
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            DROP INDEX "IX_Cards_PictureIds";
            DROP FUNCTION recall_picture_ids(text, text, text);
            """);
        migrationBuilder.DropIndex("IX_RefreshTokens_FamilyId", "RefreshTokens");
    }
}
