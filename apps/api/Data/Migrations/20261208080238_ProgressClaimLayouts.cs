using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ProgressClaimLayouts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_ProgressLpos_Figures",
                table: "ProgressLpos");

            migrationBuilder.AddColumn<int>(
                name: "FirstSequence",
                table: "ProgressLpos",
                type: "int",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<string>(
                name: "FloorsJson",
                table: "ProgressLpos",
                type: "nvarchar(max)",
                nullable: false,
                defaultValue: "[]");

            migrationBuilder.AddColumn<string>(
                name: "LayoutsJson",
                table: "ProgressLpos",
                type: "nvarchar(max)",
                nullable: false,
                defaultValue: "[]");

            migrationBuilder.AddColumn<decimal>(
                name: "OpeningQty1",
                table: "ProgressLpos",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "OpeningQty2",
                table: "ProgressLpos",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProgressLpos_Figures",
                table: "ProgressLpos",
                sql: "[LpoQty] > 0 AND [Rate] > 0 AND [Stage1Percent] > 0 AND [Stage1Percent] < 100 AND [DefaultWidth] > 0 AND [DefaultHeight] > 0 AND [OpeningQty1] >= 0 AND [OpeningQty2] >= 0 AND [FirstSequence] >= 1");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_ProgressLpos_Figures",
                table: "ProgressLpos");

            migrationBuilder.DropColumn(
                name: "FirstSequence",
                table: "ProgressLpos");

            migrationBuilder.DropColumn(
                name: "FloorsJson",
                table: "ProgressLpos");

            migrationBuilder.DropColumn(
                name: "LayoutsJson",
                table: "ProgressLpos");

            migrationBuilder.DropColumn(
                name: "OpeningQty1",
                table: "ProgressLpos");

            migrationBuilder.DropColumn(
                name: "OpeningQty2",
                table: "ProgressLpos");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProgressLpos_Figures",
                table: "ProgressLpos",
                sql: "[LpoQty] > 0 AND [Rate] > 0 AND [Stage1Percent] > 0 AND [Stage1Percent] < 100 AND [DefaultWidth] > 0 AND [DefaultHeight] > 0");
        }
    }
}
