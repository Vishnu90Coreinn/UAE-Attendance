using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class YearEndPartnerApproval : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "UserId",
                table: "FinPartners",
                type: "int",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "FinYearApprovalRequests",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Year = table.Column<int>(type: "int", nullable: false),
                    Revenue = table.Column<decimal>(type: "decimal(14,2)", precision: 14, scale: 2, nullable: false),
                    Expenses = table.Column<decimal>(type: "decimal(14,2)", precision: 14, scale: 2, nullable: false),
                    Fingerprint = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: false),
                    RequestedBy = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    RequestedUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FinYearApprovalRequests", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "FinYearApprovals",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    RequestId = table.Column<int>(type: "int", nullable: false),
                    PartnerId = table.Column<int>(type: "int", nullable: false),
                    PartnerName = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    Method = table.Column<string>(type: "nvarchar(8)", maxLength: 8, nullable: false),
                    ApprovedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    RecordedBy = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    Note = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    FileName = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: true),
                    ContentType = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: true),
                    StoredName = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FinYearApprovals", x => x.Id);
                    table.ForeignKey(
                        name: "FK_FinYearApprovals_FinPartners_PartnerId",
                        column: x => x.PartnerId,
                        principalTable: "FinPartners",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_FinYearApprovals_FinYearApprovalRequests_RequestId",
                        column: x => x.RequestId,
                        principalTable: "FinYearApprovalRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_FinPartners_UserId",
                table: "FinPartners",
                column: "UserId",
                unique: true,
                filter: "[UserId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_FinYearApprovalRequests_Year_Status",
                table: "FinYearApprovalRequests",
                columns: new[] { "Year", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_FinYearApprovals_PartnerId",
                table: "FinYearApprovals",
                column: "PartnerId");

            migrationBuilder.CreateIndex(
                name: "IX_FinYearApprovals_RequestId_PartnerId",
                table: "FinYearApprovals",
                columns: new[] { "RequestId", "PartnerId" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_FinPartners_Users_UserId",
                table: "FinPartners",
                column: "UserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            // Roles named for the partners can approve the year-end, and see the books they approve. Safe to repeat.
            foreach (var key in new[] { "finance.books.approveYear", "finance.books.view" })
            {
                migrationBuilder.Sql($@"INSERT INTO [RolePermissions] ([RoleId], [PermissionKey])
                    SELECT r.[Id], N'{key}' FROM [Roles] r
                    WHERE r.[Name] LIKE N'Partner%'
                      AND NOT EXISTS (SELECT 1 FROM [RolePermissions] x WHERE x.[RoleId] = r.[Id] AND x.[PermissionKey] = N'{key}');");
            }
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_FinPartners_Users_UserId",
                table: "FinPartners");

            migrationBuilder.DropTable(
                name: "FinYearApprovals");

            migrationBuilder.DropTable(
                name: "FinYearApprovalRequests");

            migrationBuilder.DropIndex(
                name: "IX_FinPartners_UserId",
                table: "FinPartners");

            migrationBuilder.DropColumn(
                name: "UserId",
                table: "FinPartners");
        }
    }
}
