using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class GrantClaimsPermissionsToRoles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Production ran ProgressClaims before role permissions existed there, so that migration granted nothing.
            // Give the claim permissions to the roles it meant to, once. Safe to repeat: a grant already there is left alone.
            foreach (var (role, keys) in new[]
            {
                ("Manager", new[] { "claims.view", "claims.export", "claims.edit", "claims.certify", "claims.invoice", "claims.lpos" }),
                ("HR", new[] { "claims.view", "claims.export" }),
                ("Viewer", new[] { "claims.view", "claims.export" }),
            })
            {
                foreach (var key in keys)
                {
                    migrationBuilder.Sql($@"INSERT INTO [RolePermissions] ([RoleId], [PermissionKey])
                        SELECT r.[Id], N'{key}' FROM [Roles] r
                        WHERE r.[Name] = N'{role}' AND NOT EXISTS (SELECT 1 FROM [RolePermissions] p WHERE p.[RoleId] = r.[Id] AND p.[PermissionKey] = N'{key}');");
                }
            }
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {

        }
    }
}
