using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class NoVatChosen : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "NoVatChosen",
                table: "FinEntries",
                type: "bit",
                nullable: false,
                defaultValue: false);

            // Rows uploaded from Excel with no VAT type were uploaded as "No VAT", and so were any corrections of them
            // that still carry none. Amounts and VAT figures do not change; they only stop being asked for a VAT type.
            migrationBuilder.Sql("""
                WITH Uploaded AS (
                    SELECT Id FROM FinEntries WHERE ExternalSource IN (N'Excel import', N'Excel income', N'Excel expenses')
                    UNION ALL
                    SELECT e.Id FROM FinEntries e JOIN Uploaded u ON e.ReplacesEntryId = u.Id
                )
                UPDATE FinEntries SET NoVatChosen = 1
                WHERE TaxTypeId IS NULL AND Id IN (SELECT Id FROM Uploaded)
                OPTION (MAXRECURSION 0);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "NoVatChosen",
                table: "FinEntries");
        }
    }
}
