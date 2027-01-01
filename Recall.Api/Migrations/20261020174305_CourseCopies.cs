using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Recall.Api.Migrations
{
    /// <inheritdoc />
    public partial class CourseCopies : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Courses_OwnerId",
                table: "Courses");

            migrationBuilder.AddColumn<int>(
                name: "CopiedFromId",
                table: "Courses",
                type: "integer",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Courses_CopiedFromId",
                table: "Courses",
                column: "CopiedFromId");

            migrationBuilder.CreateIndex(
                name: "IX_Courses_OwnerId_CopiedFromId",
                table: "Courses",
                columns: new[] { "OwnerId", "CopiedFromId" },
                unique: true,
                filter: "\"CopiedFromId\" IS NOT NULL");

            migrationBuilder.AddForeignKey(
                name: "FK_Courses_Courses_CopiedFromId",
                table: "Courses",
                column: "CopiedFromId",
                principalTable: "Courses",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Courses_Courses_CopiedFromId",
                table: "Courses");

            migrationBuilder.DropIndex(
                name: "IX_Courses_CopiedFromId",
                table: "Courses");

            migrationBuilder.DropIndex(
                name: "IX_Courses_OwnerId_CopiedFromId",
                table: "Courses");

            migrationBuilder.DropColumn(
                name: "CopiedFromId",
                table: "Courses");

            migrationBuilder.CreateIndex(
                name: "IX_Courses_OwnerId",
                table: "Courses",
                column: "OwnerId");
        }
    }
}
