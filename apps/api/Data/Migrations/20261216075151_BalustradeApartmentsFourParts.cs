using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class BalustradeApartmentsFourParts : Migration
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

            // A running-metre LPO has one quantity for all its parts, so the third opening quantity goes; a fourth rate comes.
            migrationBuilder.DropColumn(
                name: "OpeningQty3",
                table: "ProgressLpos");

            migrationBuilder.AddColumn<decimal>(
                name: "PartRate4",
                table: "ProgressLpos",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AlterColumn<decimal>(
                name: "OpeningQty2",
                table: "ProgressLpos",
                type: "decimal(14,3)",
                precision: 14,
                scale: 3,
                nullable: false,
                oldClrType: typeof(decimal),
                oldType: "decimal(14,2)",
                oldPrecision: 14,
                oldScale: 2);

            migrationBuilder.AlterColumn<decimal>(
                name: "OpeningQty1",
                table: "ProgressLpos",
                type: "decimal(14,3)",
                precision: 14,
                scale: 3,
                nullable: false,
                oldClrType: typeof(decimal),
                oldType: "decimal(14,2)",
                oldPrecision: 14,
                oldScale: 2);

            migrationBuilder.AddColumn<string>(
                name: "Stage4Label",
                table: "ProgressLpos",
                type: "nvarchar(120)",
                maxLength: 120,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AlterColumn<decimal>(
                name: "CertifiedQty2",
                table: "ProgressClaims",
                type: "decimal(14,3)",
                precision: 14,
                scale: 3,
                nullable: true,
                oldClrType: typeof(decimal),
                oldType: "decimal(14,2)",
                oldPrecision: 14,
                oldScale: 2,
                oldNullable: true);

            migrationBuilder.AlterColumn<decimal>(
                name: "CertifiedQty1",
                table: "ProgressClaims",
                type: "decimal(14,3)",
                precision: 14,
                scale: 3,
                nullable: true,
                oldClrType: typeof(decimal),
                oldType: "decimal(14,2)",
                oldPrecision: 14,
                oldScale: 2,
                oldNullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "Metres",
                table: "ProgressClaimLines",
                type: "decimal(14,3)",
                precision: 14,
                scale: 3,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AlterColumn<decimal>(
                name: "Quantity",
                table: "InvoiceLines",
                type: "decimal(14,3)",
                precision: 14,
                scale: 3,
                nullable: false,
                oldClrType: typeof(decimal),
                oldType: "decimal(14,2)",
                oldPrecision: 14,
                oldScale: 2);

            migrationBuilder.CreateTable(
                name: "SiteProgressApartments",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ReportId = table.Column<int>(type: "int", nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    Floor = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false, collation: "SQL_Latin1_General_CP1_CI_AS"),
                    Apartment = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false, collation: "SQL_Latin1_General_CP1_CI_AS"),
                    GlassTotal = table.Column<int>(type: "int", nullable: false),
                    GlassInstalled = table.Column<int>(type: "int", nullable: false),
                    Metres = table.Column<decimal>(type: "decimal(14,3)", precision: 14, scale: 3, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SiteProgressApartments", x => x.Id);
                    table.CheckConstraint("CK_SiteProgressApartments_Figures", "[GlassTotal] >= 1 AND [GlassInstalled] >= 0 AND [GlassInstalled] <= [GlassTotal] AND [Metres] >= 0");
                    table.ForeignKey(
                        name: "FK_SiteProgressApartments_SiteProgressReports_ReportId",
                        column: x => x.ReportId,
                        principalTable: "SiteProgressReports",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProgressLpos_Figures",
                table: "ProgressLpos",
                sql: "[LpoQty] > 0 AND [Rate] > 0 AND [Stage1Percent] > 0 AND [Stage1Percent] < 100 AND [DefaultWidth] > 0 AND [DefaultHeight] > 0 AND [OpeningQty1] >= 0 AND [OpeningQty2] >= 0 AND [FirstSequence] >= 1 AND [PartRate1] >= 0 AND [PartRate2] >= 0 AND [PartRate3] >= 0 AND [PartRate4] >= 0 AND [Unit] IN ('SQM', 'LM')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProgressClaims_Certified",
                table: "ProgressClaims",
                sql: "([CertifiedQty1] IS NULL OR [CertifiedQty1] >= 0) AND ([CertifiedQty2] IS NULL OR [CertifiedQty2] >= 0)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProgressClaimLines_Figures",
                table: "ProgressClaimLines",
                sql: "[AlignedQty] >= 0 AND [InstalledQty] >= 0 AND (([Width] > 0 AND [Height] > 0) OR ([Width] = 0 AND [Height] = 0)) AND [Metres] >= 0");

            migrationBuilder.CreateIndex(
                name: "IX_SiteProgressApartments_ReportId_Floor_Apartment",
                table: "SiteProgressApartments",
                columns: new[] { "ReportId", "Floor", "Apartment" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SiteProgressApartments");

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
                name: "Stage4Label",
                table: "ProgressLpos");

            migrationBuilder.DropColumn(
                name: "Metres",
                table: "ProgressClaimLines");

            migrationBuilder.DropColumn(
                name: "PartRate4",
                table: "ProgressLpos");

            migrationBuilder.AddColumn<decimal>(
                name: "OpeningQty3",
                table: "ProgressLpos",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AlterColumn<decimal>(
                name: "OpeningQty2",
                table: "ProgressLpos",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: false,
                oldClrType: typeof(decimal),
                oldType: "decimal(14,3)",
                oldPrecision: 14,
                oldScale: 3);

            migrationBuilder.AlterColumn<decimal>(
                name: "OpeningQty1",
                table: "ProgressLpos",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: false,
                oldClrType: typeof(decimal),
                oldType: "decimal(14,3)",
                oldPrecision: 14,
                oldScale: 3);

            migrationBuilder.AlterColumn<decimal>(
                name: "CertifiedQty2",
                table: "ProgressClaims",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: true,
                oldClrType: typeof(decimal),
                oldType: "decimal(14,3)",
                oldPrecision: 14,
                oldScale: 3,
                oldNullable: true);

            migrationBuilder.AlterColumn<decimal>(
                name: "CertifiedQty1",
                table: "ProgressClaims",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: true,
                oldClrType: typeof(decimal),
                oldType: "decimal(14,3)",
                oldPrecision: 14,
                oldScale: 3,
                oldNullable: true);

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

            migrationBuilder.AlterColumn<decimal>(
                name: "Quantity",
                table: "InvoiceLines",
                type: "decimal(14,2)",
                precision: 14,
                scale: 2,
                nullable: false,
                oldClrType: typeof(decimal),
                oldType: "decimal(14,3)",
                oldPrecision: 14,
                oldScale: 3);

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
    }
}
