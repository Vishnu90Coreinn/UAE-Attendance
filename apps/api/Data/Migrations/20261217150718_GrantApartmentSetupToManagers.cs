using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class GrantApartmentSetupToManagers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Setting apartments up (adding, removing, glass count, metres) is now its own right. Roles that lock floors, the managers,
            // keep doing it; a supervisor goes on updating the glass installed. Safe to repeat.
            migrationBuilder.Sql(@"INSERT INTO [RolePermissions] ([RoleId], [PermissionKey])
                SELECT p.[RoleId], N'progress.apartments' FROM [RolePermissions] p
                WHERE p.[PermissionKey] = N'progress.lock'
                  AND NOT EXISTS (SELECT 1 FROM [RolePermissions] x WHERE x.[RoleId] = p.[RoleId] AND x.[PermissionKey] = N'progress.apartments');");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"DELETE FROM [RolePermissions] WHERE [PermissionKey] = N'progress.apartments';");
        }
    }
}
