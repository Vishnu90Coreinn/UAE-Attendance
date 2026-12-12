using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddRolesAndPermissions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Roles",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Name = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false, collation: "SQL_Latin1_General_CP1_CI_AS"),
                    Description = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    IsSystem = table.Column<bool>(type: "bit", nullable: false),
                    AssignableByUserManagers = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Roles", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "RolePermissions",
                columns: table => new
                {
                    RoleId = table.Column<int>(type: "int", nullable: false),
                    PermissionKey = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RolePermissions", x => new { x.RoleId, x.PermissionKey });
                    table.ForeignKey(
                        name: "FK_RolePermissions_Roles_RoleId",
                        column: x => x.RoleId,
                        principalTable: "Roles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Roles_Name",
                table: "Roles",
                column: "Name",
                unique: true);

            // The built-in roles, with the access each had before permissions existed. The Administrator has no rows: it holds every key.
            migrationBuilder.InsertData(
                table: "Roles",
                columns: new[] { "Id", "Name", "Description", "IsSystem", "AssignableByUserManagers" },
                values: new object[] { 1, "Administrator", "Full access to everything.", true, false });
            migrationBuilder.InsertData(
                table: "Roles",
                columns: new[] { "Id", "Name", "Description", "IsSystem", "AssignableByUserManagers" },
                values: new object[] { 2, "Manager", "Manages workers, approves, runs payroll and manages other accounts.", false, false });
            migrationBuilder.InsertData(
                table: "Roles",
                columns: new[] { "Id", "Name", "Description", "IsSystem", "AssignableByUserManagers" },
                values: new object[] { 3, "Supervisor", "Enters site attendance and raises leave; never sees pay.", false, true });
            migrationBuilder.InsertData(
                table: "Roles",
                columns: new[] { "Id", "Name", "Description", "IsSystem", "AssignableByUserManagers" },
                values: new object[] { 4, "HR", "Head-office HR and accounts.", false, true });
            migrationBuilder.InsertData(
                table: "Roles",
                columns: new[] { "Id", "Name", "Description", "IsSystem", "AssignableByUserManagers" },
                values: new object[] { 5, "Viewer", "Partner: sees and downloads, changes nothing.", false, true });
            migrationBuilder.InsertData(
                table: "Roles",
                columns: new[] { "Id", "Name", "Description", "IsSystem", "AssignableByUserManagers" },
                values: new object[] { 6, "Employee", "Office employee: own attendance, leave and letters only.", true, true });

            foreach (var (roleId, keys) in new[]
            {
                (2, new[]   // Manager
                {
                    "dashboard.view", "workers.view", "workers.pay.view", "workers.export", "workers.create", "workers.edit",
                    "workers.pay.edit", "workers.deactivate", "workers.delete", "workers.login.link", "workers.login.manage",
                    "attendance.view", "attendance.edit", "attendance.approve", "attendance.export", "leave.view",
                    "leave.create", "leave.approve", "leave.delete", "leave.export", "payroll.view", "payroll.export",
                    "payroll.pay", "payroll.finalise", "deductions.view", "deductions.edit", "deductions.types",
                    "deductions.advances", "deductions.own", "staffAttendance.view", "staffAttendance.edit",
                    "staffAttendance.export", "staffLeave.view", "staffLeave.approve", "staffLeave.types", "staffLeave.export",
                    "staffPayroll.view", "staffPayroll.export", "staffPayroll.payslip", "staffPayroll.finalise", "invoices.view",
                    "invoices.export", "invoices.create", "invoices.edit", "invoices.delete", "invoices.issue",
                    "invoices.cancel", "invoices.payment.add", "invoices.payment.remove", "invoices.clients", "letters.view",
                    "letters.request", "letters.prepareOwn", "letters.prepareEmployee", "letters.approve", "letters.download",
                    "progress.view", "progress.export", "progress.edit", "progress.lock", "progress.projects", "progress.delete",
                    "finance.overview.view", "finance.accounts.view", "finance.accounts.manage", "finance.accounts.transfer",
                    "finance.expenses.view", "finance.expenses.create", "finance.expenses.edit", "finance.expenses.void",
                    "finance.expenses.approve", "finance.expenses.import", "finance.income.view", "finance.income.create",
                    "finance.income.edit", "finance.income.void", "finance.income.import", "finance.bills.view",
                    "finance.bills.create", "finance.bills.pay", "finance.bills.void", "finance.pettyCash.view",
                    "finance.pettyCash.manage", "finance.cheques.view", "finance.cheques.edit", "finance.cheques.status",
                    "finance.vouchers.view", "finance.vouchers.edit", "finance.payees.view", "finance.payees.manage",
                    "finance.partners.view", "finance.partners.manage", "finance.partners.capital", "finance.vat.view",
                    "finance.vat.export", "finance.books.view", "finance.books.export", "finance.books.journals",
                    "finance.books.recurring", "finance.books.chart", "finance.books.closeYear", "finance.reports.view",
                    "finance.reports.export", "finance.setup.categories", "finance.setup.taxPeriod", "finance.setup.monthLock",
                    "finance.setup.staff", "finance.setup.numbering", "users.view", "users.manage", "settings.view",
                    "settings.company", "settings.documents", "settings.staff",
                }),
                (3, new[]   // Supervisor
                {
                    "workers.view", "attendance.view", "attendance.edit", "attendance.export", "leave.view", "leave.create",
                    "leave.export", "letters.request", "progress.view", "progress.export", "progress.edit",
                }),
                (4, new[]   // HR
                {
                    "dashboard.view", "workers.view", "workers.pay.view", "workers.export", "workers.edit", "workers.login.link",
                    "attendance.view", "attendance.export", "leave.view", "leave.export", "payroll.view", "payroll.export",
                    "payroll.pay", "deductions.view", "deductions.edit", "deductions.types", "deductions.advances",
                    "staffAttendance.view", "staffAttendance.edit", "staffAttendance.export", "staffLeave.view",
                    "staffLeave.export", "staffPayroll.view", "staffPayroll.export", "invoices.view", "invoices.export",
                    "invoices.payment.add", "letters.view", "letters.prepareAll", "letters.download", "finance.overview.view",
                    "finance.accounts.view", "finance.accounts.manage", "finance.accounts.transfer", "finance.expenses.view",
                    "finance.expenses.create", "finance.expenses.edit", "finance.expenses.void", "finance.expenses.approve",
                    "finance.expenses.import", "finance.income.view", "finance.income.create", "finance.income.edit",
                    "finance.income.void", "finance.income.import", "finance.bills.view", "finance.bills.create",
                    "finance.bills.pay", "finance.bills.void", "finance.pettyCash.view", "finance.pettyCash.manage",
                    "finance.cheques.view", "finance.cheques.edit", "finance.cheques.status", "finance.vouchers.view",
                    "finance.vouchers.edit", "finance.payees.view", "finance.payees.manage", "finance.partners.view",
                    "finance.partners.manage", "finance.partners.capital", "finance.vat.view", "finance.vat.export",
                    "finance.books.view", "finance.books.export", "finance.books.journals", "finance.books.recurring",
                    "finance.books.chart", "finance.books.closeYear", "finance.reports.view", "finance.reports.export",
                    "finance.setup.categories", "finance.setup.taxPeriod", "finance.setup.monthLock", "finance.setup.staff",
                    "finance.setup.numbering",
                }),
                (5, new[]   // Viewer
                {
                    "dashboard.view", "workers.view", "workers.pay.view", "workers.export", "attendance.view",
                    "attendance.export", "leave.view", "leave.export", "payroll.view", "payroll.export", "deductions.view",
                    "staffAttendance.view", "staffAttendance.export", "staffLeave.view", "staffLeave.export",
                    "staffPayroll.view", "staffPayroll.export", "staffPayroll.payslip", "invoices.view", "invoices.export",
                    "letters.view", "letters.download", "progress.view", "progress.export", "finance.overview.view",
                    "finance.accounts.view", "finance.expenses.view", "finance.income.view", "finance.bills.view",
                    "finance.pettyCash.view", "finance.cheques.view", "finance.vouchers.view", "finance.payees.view",
                    "finance.partners.view", "finance.vat.view", "finance.vat.export", "finance.books.view",
                    "finance.books.export", "finance.reports.view", "finance.reports.export",
                }),
            })
            {
                foreach (var key in keys)
                    migrationBuilder.InsertData("RolePermissions", new[] { "RoleId", "PermissionKey" }, new object[] { roleId, key });
            }
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "RolePermissions");

            migrationBuilder.DropTable(
                name: "Roles");
        }
    }
}
