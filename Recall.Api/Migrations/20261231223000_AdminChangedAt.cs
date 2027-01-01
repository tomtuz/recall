using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Recall.Api.Migrations;

public partial class AdminChangedAt : Migration
{
    // Null for every course there is: nobody recorded who made the older changes.
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.AddColumn<System.DateTime>("AdminChangedAt", "Courses", "timestamp with time zone", nullable: true);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropColumn("AdminChangedAt", "Courses");
}
