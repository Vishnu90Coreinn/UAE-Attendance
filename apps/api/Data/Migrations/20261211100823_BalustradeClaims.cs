using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class BalustradeClaims : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_ProgressLpos_Figures",
                table: "ProgressLpos");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ProgressClaims_Certified",
                table: "ProgressClaims");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ProgressClaimLines_Figures",
                table: "ProgressClaimLines");

            migrationBuilder.AddColumn<decimal>(
                name: "OpeningQty3",
                table: "ProgressLpos",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "PartRate1",
                table: "ProgressLpos",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "PartRate2",
                table: "ProgressLpos",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "PartRate3",
                table: "ProgressLpos",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<string>(
                name: "Stage3Label",
                table: "ProgressLpos",
                type: "nvarchar(120)",
                maxLength: 120,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Unit",
                table: "ProgressLpos",
                type: "nvarchar(3)",
                maxLength: 3,
                nullable: false,
                defaultValue: "SQM");

            migrationBuilder.AddColumn<decimal>(
                name: "CertifiedQty3",
                table: "ProgressClaims",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "Metres1",
                table: "ProgressClaimLines",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "Metres2",
                table: "ProgressClaimLines",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "Metres3",
                table: "ProgressClaimLines",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProgressLpos_Figures",
                table: "ProgressLpos",
                sql: "[LpoQty] > 0 AND [Rate] > 0 AND [Stage1Percent] > 0 AND [Stage1Percent] < 100 AND [DefaultWidth] > 0 AND [DefaultHeight] > 0 AND [OpeningQty1] >= 0 AND [OpeningQty2] >= 0 AND [FirstSequence] >= 1 AND [OpeningQty3] >= 0 AND [PartRate1] >= 0 AND [PartRate2] >= 0 AND [PartRate3] >= 0 AND [Unit] IN ('SQM', 'LM')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProgressClaims_Certified",
                table: "ProgressClaims",
                sql: "([CertifiedQty1] IS NULL OR [CertifiedQty1] >= 0) AND ([CertifiedQty2] IS NULL OR [CertifiedQty2] >= 0) AND ([CertifiedQty3] IS NULL OR [CertifiedQty3] >= 0)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProgressClaimLines_Figures",
                table: "ProgressClaimLines",
                sql: "[AlignedQty] >= 0 AND [InstalledQty] >= 0 AND (([Width] > 0 AND [Height] > 0) OR ([Width] = 0 AND [Height] = 0)) AND [Metres1] >= 0 AND [Metres2] >= 0 AND [Metres3] >= 0");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_ProgressLpos_Figures",
                table: "ProgressLpos");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ProgressClaims_Certified",
                table: "ProgressClaims");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ProgressClaimLines_Figures",
                table: "ProgressClaimLines");

            migrationBuilder.DropColumn(
                name: "OpeningQty3",
                table: "ProgressLpos");

            migrationBuilder.DropColumn(
                name: "PartRate1",
                table: "ProgressLpos");

            migrationBuilder.DropColumn(
                name: "PartRate2",
                table: "ProgressLpos");

            migrationBuilder.DropColumn(
                name: "PartRate3",
                table: "ProgressLpos");

            migrationBuilder.DropColumn(
                name: "Stage3Label",
                table: "ProgressLpos");

            migrationBuilder.DropColumn(
                name: "Unit",
                table: "ProgressLpos");

            migrationBuilder.DropColumn(
                name: "CertifiedQty3",
                table: "ProgressClaims");

            migrationBuilder.DropColumn(
                name: "Metres1",
                table: "ProgressClaimLines");

            migrationBuilder.DropColumn(
                name: "Metres2",
                table: "ProgressClaimLines");

            migrationBuilder.DropColumn(
                name: "Metres3",
                table: "ProgressClaimLines");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProgressLpos_Figures",
                table: "ProgressLpos",
                sql: "[LpoQty] > 0 AND [Rate] > 0 AND [Stage1Percent] > 0 AND [Stage1Percent] < 100 AND [DefaultWidth] > 0 AND [DefaultHeight] > 0 AND [OpeningQty1] >= 0 AND [OpeningQty2] >= 0 AND [FirstSequence] >= 1");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProgressClaims_Certified",
                table: "ProgressClaims",
                sql: "([CertifiedQty1] IS NULL OR [CertifiedQty1] >= 0) AND ([CertifiedQty2] IS NULL OR [CertifiedQty2] >= 0)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProgressClaimLines_Figures",
                table: "ProgressClaimLines",
                sql: "[AlignedQty] >= 0 AND [InstalledQty] >= 0 AND [Width] > 0 AND [Height] > 0");
        }
    }
}
