using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class DocumentExpiry : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateOnly>(
                name: "EmiratesIdExpiry",
                table: "Workers",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "EmiratesIdIssue",
                table: "Workers",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "PassportExpiry",
                table: "Workers",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "VisaExpiry",
                table: "Workers",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "VisaIssue",
                table: "Workers",
                type: "date",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "DocumentReminderState",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false),
                    SentThrough = table.Column<DateOnly>(type: "date", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DocumentReminderState", x => x.Id);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DocumentReminderState");

            migrationBuilder.DropColumn(
                name: "EmiratesIdExpiry",
                table: "Workers");

            migrationBuilder.DropColumn(
                name: "EmiratesIdIssue",
                table: "Workers");

            migrationBuilder.DropColumn(
                name: "PassportExpiry",
                table: "Workers");

            migrationBuilder.DropColumn(
                name: "VisaExpiry",
                table: "Workers");

            migrationBuilder.DropColumn(
                name: "VisaIssue",
                table: "Workers");
        }
    }
}
