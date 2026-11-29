using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddFinVouchers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DrawerBank",
                table: "FinCheques",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "FinVouchers",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Type = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    Number = table.Column<int>(type: "int", nullable: false),
                    Date = table.Column<DateOnly>(type: "date", nullable: false),
                    Party = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: false),
                    Purpose = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false),
                    Method = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    BankName = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: true),
                    ChequeNo = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: true),
                    ChequeDate = table.Column<DateOnly>(type: "date", nullable: true),
                    EntryId = table.Column<int>(type: "int", nullable: true),
                    ChequeId = table.Column<int>(type: "int", nullable: true),
                    VoidKind = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: true),
                    VoidReason = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: true),
                    VoidedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CreatedBy = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FinVouchers", x => x.Id);
                    table.CheckConstraint("CK_FinVouchers_Amount", "[Amount] > 0");
                    table.CheckConstraint("CK_FinVouchers_Type", "[Type] IN ('Receipt', 'Payment')");
                    table.ForeignKey(
                        name: "FK_FinVouchers_FinCheques_ChequeId",
                        column: x => x.ChequeId,
                        principalTable: "FinCheques",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_FinVouchers_FinEntries_EntryId",
                        column: x => x.EntryId,
                        principalTable: "FinEntries",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "FinVoucherSettings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false),
                    NextReceiptNo = table.Column<int>(type: "int", nullable: false),
                    NextPaymentNo = table.Column<int>(type: "int", nullable: false),
                    StartsUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FinVoucherSettings", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_FinVouchers_ChequeId",
                table: "FinVouchers",
                column: "ChequeId",
                unique: true,
                filter: "[ChequeId] IS NOT NULL AND [VoidedUtc] IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_FinVouchers_Date",
                table: "FinVouchers",
                column: "Date");

            migrationBuilder.CreateIndex(
                name: "IX_FinVouchers_EntryId",
                table: "FinVouchers",
                column: "EntryId",
                unique: true,
                filter: "[EntryId] IS NOT NULL AND [VoidedUtc] IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_FinVouchers_Type_Number",
                table: "FinVouchers",
                columns: new[] { "Type", "Number" },
                unique: true);

            // Payments recorded from this moment get vouchers; everything already in the books does not.
            migrationBuilder.Sql("INSERT INTO FinVoucherSettings (Id, NextReceiptNo, NextPaymentNo, StartsUtc) VALUES (1, 1, 1, SYSUTCDATETIME());");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "FinVouchers");

            migrationBuilder.DropTable(
                name: "FinVoucherSettings");

            migrationBuilder.DropColumn(
                name: "DrawerBank",
                table: "FinCheques");
        }
    }
}
