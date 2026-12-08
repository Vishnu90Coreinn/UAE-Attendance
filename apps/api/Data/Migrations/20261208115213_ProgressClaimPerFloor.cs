using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ProgressClaimPerFloor : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_ProgressItemTypes_Size",
                table: "ProgressItemTypes");

            migrationBuilder.DropColumn(
                name: "LayoutsJson",
                table: "ProgressLpos");

            migrationBuilder.AddColumn<int>(
                name: "PerFloor",
                table: "ProgressItemTypes",
                type: "int",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProgressItemTypes_Size",
                table: "ProgressItemTypes",
                sql: "[Width] > 0 AND [Height] > 0 AND [PerFloor] >= 1");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_ProgressItemTypes_Size",
                table: "ProgressItemTypes");

            migrationBuilder.DropColumn(
                name: "PerFloor",
                table: "ProgressItemTypes");

            migrationBuilder.AddColumn<string>(
                name: "LayoutsJson",
                table: "ProgressLpos",
                type: "nvarchar(max)",
                nullable: false,
                defaultValue: "[]");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProgressItemTypes_Size",
                table: "ProgressItemTypes",
                sql: "[Width] > 0 AND [Height] > 0");
        }
    }
}
