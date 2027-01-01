using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Recall.Api.Migrations
{
    /// <inheritdoc />
    public partial class UniqueCourseCodes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Courses_Code",
                table: "Courses");

            // Every course gets a new random code (same alphabet as CourseCodes) before the index
            // becomes unique. Only "Code" changes: ids, topics, cards and progress stay as they are.
            migrationBuilder.Sql("""
                DO $$
                DECLARE
                    alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
                    course record;
                    drawn text;
                BEGIN
                    FOR course IN SELECT "Id" FROM "Courses" ORDER BY "Id" LOOP
                        LOOP
                            SELECT string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
                                INTO drawn FROM generate_series(1, 8);
                            EXIT WHEN NOT EXISTS (SELECT 1 FROM "Courses" WHERE "Code" = drawn);
                        END LOOP;
                        UPDATE "Courses" SET "Code" = drawn WHERE "Id" = course."Id";
                    END LOOP;
                END $$;
                """);

            migrationBuilder.CreateIndex(
                name: "IX_Courses_Code",
                table: "Courses",
                column: "Code",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Courses_Code",
                table: "Courses");

            migrationBuilder.CreateIndex(
                name: "IX_Courses_Code",
                table: "Courses",
                column: "Code");
        }
    }
}
