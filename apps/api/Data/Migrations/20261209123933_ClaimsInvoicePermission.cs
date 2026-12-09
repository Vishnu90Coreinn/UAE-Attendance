using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ClaimsInvoicePermission : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Raising a claim's tax invoice used to come with certifying it: roles that certify keep doing both.
            migrationBuilder.Sql(@"INSERT INTO [RolePermissions] ([RoleId], [PermissionKey])
                SELECT p.[RoleId], N'claims.invoice' FROM [RolePermissions] p
                WHERE p.[PermissionKey] = N'claims.certify'
                  AND NOT EXISTS (SELECT 1 FROM [RolePermissions] x WHERE x.[RoleId] = p.[RoleId] AND x.[PermissionKey] = N'claims.invoice');");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"DELETE FROM [RolePermissions] WHERE [PermissionKey] = N'claims.invoice';");
        }
    }
}
