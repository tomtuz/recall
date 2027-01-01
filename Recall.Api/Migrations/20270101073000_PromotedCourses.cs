using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Recall.Api.Data;

namespace Recall.Api.Migrations;

[DbContext(typeof(RecallDbContext))]
[Migration("20270101073000_PromotedCourses")]
public class PromotedCourses : Migration
{
    // The default stays: the version before, which does not know the column, can still add courses.
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            "Promoted",
            "Courses",
            "boolean",
            nullable: false,
            defaultValue: false
        );
        migrationBuilder.AddCheckConstraint(
            "CK_Courses_PromotedIsPublic",
            "Courses",
            "NOT \"Promoted\" OR \"Visibility\" = 1"
        );
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropCheckConstraint("CK_Courses_PromotedIsPublic", "Courses");
        migrationBuilder.DropColumn("Promoted", "Courses");
    }
}
