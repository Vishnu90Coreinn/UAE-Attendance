using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ClassifyPnlGroups : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Where the existing expense accounts sit on the Profit & Loss. The cost of the workers is the direct cost of a manpower company's revenue:
            // the accounts the worker categories post to (older books made one per category), and the standard chart's worker accounts while they are
            // still as it made them. Bank charges are a finance cost. Accounts already given a group are left alone; everything else stays operating.
            migrationBuilder.Sql(@"
UPDATE la SET PnlGroup = 'CostOfRevenue'
FROM LedgerAccounts la
WHERE la.Type = 'Expense' AND la.PnlGroup IS NULL AND (
    EXISTS (SELECT 1 FROM FinCategories c WHERE c.LedgerAccountId = la.Id AND c.Kind = 'Expense' AND c.Name IN
        ('Monthly Salary', 'Worker Accommodation Rent', 'Worker Transportation', 'Government-related procedures for workers', 'Commission for Labor'))
    OR (la.Code = '5100' AND la.Name = 'Salaries and wages')
    OR (la.Code = '5200' AND la.Name = 'Worker accommodation rent')
    OR (la.Code = '5210' AND la.Name = 'Worker transportation')
    OR (la.Code = '5300' AND la.Name = 'Government fees and worker procedures')
    OR (la.Code = '5320' AND la.Name = 'Recruitment commission'));
UPDATE LedgerAccounts SET PnlGroup = 'FinanceCost' WHERE Type = 'Expense' AND PnlGroup IS NULL AND Code = '5600' AND Name = 'Bank charges';");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The groups are a reading choice only; going back leaves them for the column's own migration to drop.
        }
    }
}
