using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ManagersManageRoles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Managers now create and change roles too, within what they hold themselves.
            migrationBuilder.Sql(@"INSERT INTO [RolePermissions] ([RoleId], [PermissionKey])
                SELECT r.[Id], N'roles.manage' FROM [Roles] r
                WHERE r.[Name] = N'Manager' AND NOT EXISTS (SELECT 1 FROM [RolePermissions] p WHERE p.[RoleId] = r.[Id] AND p.[PermissionKey] = N'roles.manage');");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"DELETE FROM [RolePermissions] WHERE [PermissionKey] = N'roles.manage';");
        }
    }
}
