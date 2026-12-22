using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class MonthlyExpense : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "MonthlyExpenseSheets",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Year = table.Column<int>(type: "int", nullable: false),
                    Month = table.Column<int>(type: "int", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MonthlyExpenseSheets", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "MonthlyExpenseLine",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    SheetId = table.Column<int>(type: "int", nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Note = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MonthlyExpenseLine", x => x.Id);
                    table.ForeignKey(
                        name: "FK_MonthlyExpenseLine_MonthlyExpenseSheets_SheetId",
                        column: x => x.SheetId,
                        principalTable: "MonthlyExpenseSheets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "MonthlyExpenseItem",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    LineId = table.Column<int>(type: "int", nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Reference = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MonthlyExpenseItem", x => x.Id);
                    table.ForeignKey(
                        name: "FK_MonthlyExpenseItem_MonthlyExpenseLine_LineId",
                        column: x => x.LineId,
                        principalTable: "MonthlyExpenseLine",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MonthlyExpenseItem_LineId",
                table: "MonthlyExpenseItem",
                column: "LineId");

            migrationBuilder.CreateIndex(
                name: "IX_MonthlyExpenseLine_SheetId",
                table: "MonthlyExpenseLine",
                column: "SheetId");

            migrationBuilder.CreateIndex(
                name: "IX_MonthlyExpenseSheets_Year_Month",
                table: "MonthlyExpenseSheets",
                columns: new[] { "Year", "Month" },
                unique: true);

            // Whoever can see expenses can see the sheet (the Partner included); whoever can add expenses can prepare it.
            foreach (var (held, key) in new[]
            {
                ("finance.expenses.view", "finance.monthlyExpense.view"),
                ("finance.expenses.create", "finance.monthlyExpense.edit"),
            })
            {
                migrationBuilder.Sql($@"INSERT INTO [RolePermissions] ([RoleId], [PermissionKey])
                    SELECT p.[RoleId], N'{key}' FROM [RolePermissions] p
                    WHERE p.[PermissionKey] = N'{held}'
                      AND NOT EXISTS (SELECT 1 FROM [RolePermissions] x WHERE x.[RoleId] = p.[RoleId] AND x.[PermissionKey] = N'{key}');");
            }
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"DELETE FROM [RolePermissions] WHERE [PermissionKey] LIKE N'finance.monthlyExpense.%';");

            migrationBuilder.DropTable(
                name: "MonthlyExpenseItem");

            migrationBuilder.DropTable(
                name: "MonthlyExpenseLine");

            migrationBuilder.DropTable(
                name: "MonthlyExpenseSheets");
        }
    }
}
