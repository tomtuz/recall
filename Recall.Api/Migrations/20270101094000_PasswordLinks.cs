using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Recall.Api.Migrations;

[DbContext(typeof(RecallDbContext))]
[Migration("20270101094000_PasswordLinks")]
public class PasswordLinks : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql(
            """
            CREATE TABLE "PasswordLinks" (
                "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                "UserId" integer NOT NULL REFERENCES "Users" ("Id") ON DELETE CASCADE,
                "IssuerId" integer,
                "Digest" bytea UNIQUE,
                "IssuedAt" timestamptz NOT NULL,
                "UsedAt" timestamptz
            );
            CREATE UNIQUE INDEX "OnePasswordLink" ON "PasswordLinks" ("UserId")
                WHERE "Digest" IS NOT NULL;
            CREATE INDEX "PasswordLinkHistory" ON "PasswordLinks" ("UserId", "IssuedAt");
            CREATE INDEX "PasswordLinkExpiry" ON "PasswordLinks" ("IssuedAt");
            """
        );

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropTable("PasswordLinks");
}
