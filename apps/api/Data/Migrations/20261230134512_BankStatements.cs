using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class BankStatements : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "FinBankStatements",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    AccountId = table.Column<int>(type: "int", nullable: false),
                    Year = table.Column<int>(type: "int", nullable: false),
                    Month = table.Column<int>(type: "int", nullable: true),
                    StoredName = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    FileName = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    Size = table.Column<int>(type: "int", nullable: false),
                    UploadedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UploadedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ReplacedUtc = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FinBankStatements", x => x.Id);
                    table.CheckConstraint("CK_FinBankStatements_Month", "[Month] IS NULL OR ([Month] >= 1 AND [Month] <= 12)");
                    table.ForeignKey(
                        name: "FK_FinBankStatements_FinAccounts_AccountId",
                        column: x => x.AccountId,
                        principalTable: "FinAccounts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_FinBankStatements_AccountId_Year_Month",
                table: "FinBankStatements",
                columns: new[] { "AccountId", "Year", "Month" },
                unique: true,
                filter: "[ReplacedUtc] IS NULL");

            // Who starts with what; an Administrator can change it under Users. Safe to repeat.
            foreach (var (role, keys) in new[]
            {
                ("Manager", new[] { "finance.statements.view", "finance.statements.upload", "finance.statements.export", "finance.statements.delete" }),
                ("Viewer", new[] { "finance.statements.view", "finance.statements.export" }),
            })
            {
                foreach (var key in keys)
                {
                    migrationBuilder.Sql($@"INSERT INTO [RolePermissions] ([RoleId], [PermissionKey])
                        SELECT r.[Id], N'{key}' FROM [Roles] r
                        WHERE r.[Name] = N'{role}' AND NOT EXISTS (SELECT 1 FROM [RolePermissions] p WHERE p.[RoleId] = r.[Id] AND p.[PermissionKey] = N'{key}');");
                }
            }
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"DELETE FROM [RolePermissions] WHERE [PermissionKey] LIKE N'finance.statements.%';");
            migrationBuilder.DropTable(
                name: "FinBankStatements");
        }
    }
}
