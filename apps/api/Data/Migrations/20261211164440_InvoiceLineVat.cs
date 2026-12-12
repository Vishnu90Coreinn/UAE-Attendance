using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class InvoiceLineVat : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Invoices_VatTreatment",
                table: "Invoices");

            migrationBuilder.AddColumn<string>(
                name: "VatTreatment",
                table: "InvoiceLines",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Standard");

            // Lines raised before this carried their invoice's VAT type.
            migrationBuilder.Sql("UPDATE l SET l.[VatTreatment] = i.[VatTreatment] FROM [InvoiceLines] l JOIN [Invoices] i ON i.[Id] = l.[InvoiceId] WHERE i.[VatTreatment] <> 'Standard';");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Invoices_VatTreatment",
                table: "Invoices",
                sql: "[VatTreatment] IN ('Standard','ZeroRated','Exempt','Mixed') AND ([VatTreatment] IN ('Standard','Mixed') OR [VatTotal] = 0)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_InvoiceLines_VatTreatment",
                table: "InvoiceLines",
                sql: "[VatTreatment] IN ('Standard','ZeroRated','Exempt') AND ([VatTreatment] = 'Standard' OR [Vat] = 0)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Invoices_VatTreatment",
                table: "Invoices");

            migrationBuilder.DropCheckConstraint(
                name: "CK_InvoiceLines_VatTreatment",
                table: "InvoiceLines");

            migrationBuilder.DropColumn(
                name: "VatTreatment",
                table: "InvoiceLines");

            migrationBuilder.Sql("UPDATE [Invoices] SET [VatTreatment] = 'Standard' WHERE [VatTreatment] = 'Mixed';");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Invoices_VatTreatment",
                table: "Invoices",
                sql: "[VatTreatment] IN ('Standard','ZeroRated','Exempt') AND ([VatTreatment] = 'Standard' OR [VatTotal] = 0)");
        }
    }
}
