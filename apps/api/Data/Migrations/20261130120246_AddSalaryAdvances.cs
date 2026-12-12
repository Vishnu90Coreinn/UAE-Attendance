using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddSalaryAdvances : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "AdvanceWorkerId",
                table: "FinEntries",
                type: "int",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_FinEntries_AdvanceWorkerId",
                table: "FinEntries",
                column: "AdvanceWorkerId",
                filter: "[AdvanceWorkerId] IS NOT NULL");

            migrationBuilder.AddForeignKey(
                name: "FK_FinEntries_Workers_AdvanceWorkerId",
                table: "FinEntries",
                column: "AdvanceWorkerId",
                principalTable: "Workers",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_FinEntries_Workers_AdvanceWorkerId",
                table: "FinEntries");

            migrationBuilder.DropIndex(
                name: "IX_FinEntries_AdvanceWorkerId",
                table: "FinEntries");

            migrationBuilder.DropColumn(
                name: "AdvanceWorkerId",
                table: "FinEntries");
        }
    }
}
