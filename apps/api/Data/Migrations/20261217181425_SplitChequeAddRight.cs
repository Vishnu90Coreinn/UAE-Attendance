using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class SplitChequeAddRight : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // "Add or change cheques" was one switch. A role that held it keeps doing both, by being given the new Add right;
            // "finance.cheques.edit" now means changing only. Safe to repeat.
            migrationBuilder.Sql(@"INSERT INTO [RolePermissions] ([RoleId], [PermissionKey])
                SELECT p.[RoleId], N'finance.cheques.add' FROM [RolePermissions] p
                WHERE p.[PermissionKey] = N'finance.cheques.edit'
                  AND NOT EXISTS (SELECT 1 FROM [RolePermissions] x WHERE x.[RoleId] = p.[RoleId] AND x.[PermissionKey] = N'finance.cheques.add');");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"DELETE FROM [RolePermissions] WHERE [PermissionKey] = N'finance.cheques.add';");
        }
    }
}
