using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class DeductionApprovals : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "DeductionRequests",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Kind = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    WorkerId = table.Column<int>(type: "int", nullable: false),
                    Year = table.Column<int>(type: "int", nullable: false),
                    Month = table.Column<int>(type: "int", nullable: false),
                    DeductionTypeId = table.Column<int>(type: "int", nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(9,2)", precision: 9, scale: 2, nullable: false),
                    Note = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    AdvanceDate = table.Column<DateOnly>(type: "date", nullable: true),
                    AccountId = table.Column<int>(type: "int", nullable: true),
                    Status = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    RequestedByUserId = table.Column<int>(type: "int", nullable: false),
                    RequestedBy = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    RequestedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    DecidedBy = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    DecidedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    DecisionNote = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    EntryId = table.Column<int>(type: "int", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeductionRequests", x => x.Id);
                    table.CheckConstraint("CK_DeductionRequests_Amount", "[Amount] > 0");
                    table.CheckConstraint("CK_DeductionRequests_Month", "[Month] BETWEEN 1 AND 12");
                    table.ForeignKey(
                        name: "FK_DeductionRequests_DeductionTypes_DeductionTypeId",
                        column: x => x.DeductionTypeId,
                        principalTable: "DeductionTypes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DeductionRequests_Workers_WorkerId",
                        column: x => x.WorkerId,
                        principalTable: "Workers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_DeductionRequests_DeductionTypeId",
                table: "DeductionRequests",
                column: "DeductionTypeId");

            migrationBuilder.CreateIndex(
                name: "IX_DeductionRequests_WorkerId",
                table: "DeductionRequests",
                column: "WorkerId");

            migrationBuilder.CreateIndex(
                name: "IX_DeductionRequests_Year_Month_Status",
                table: "DeductionRequests",
                columns: new[] { "Year", "Month", "Status" });

            // The two old keys are split: whoever could "add or change" deductions keeps both halves, whoever could "give or
            // cancel" advances keeps cancelling. Only managers approve, so HR's new deductions and advances wait for one.
            foreach (var (source, key) in new[]
            {
                ("deductions.edit", "deductions.add"),
                ("deductions.advances", "deductions.advances.cancel"),
            })
            {
                migrationBuilder.Sql($@"INSERT INTO [RolePermissions] ([RoleId], [PermissionKey])
                    SELECT p.[RoleId], N'{key}' FROM [RolePermissions] p
                    WHERE p.[PermissionKey] = N'{source}' AND NOT EXISTS (SELECT 1 FROM [RolePermissions] q WHERE q.[RoleId] = p.[RoleId] AND q.[PermissionKey] = N'{key}');");
            }
            migrationBuilder.Sql(@"INSERT INTO [RolePermissions] ([RoleId], [PermissionKey])
                SELECT r.[Id], N'deductions.approve' FROM [Roles] r
                WHERE r.[Name] = N'Manager' AND NOT EXISTS (SELECT 1 FROM [RolePermissions] p WHERE p.[RoleId] = r.[Id] AND p.[PermissionKey] = N'deductions.approve');");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"DELETE FROM [RolePermissions] WHERE [PermissionKey] IN (N'deductions.add', N'deductions.advances.cancel', N'deductions.approve');");
            migrationBuilder.DropTable(
                name: "DeductionRequests");
        }
    }
}
