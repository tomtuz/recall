using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Recall.Api.Migrations;

public partial class ShareDiagnostics : Migration
{
    // Off for every account there is: only the person's own click switches it on.
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.AddColumn<bool>("ShareDiagnostics", "Users", "boolean", nullable: false, defaultValue: false);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropColumn("ShareDiagnostics", "Users");
}
