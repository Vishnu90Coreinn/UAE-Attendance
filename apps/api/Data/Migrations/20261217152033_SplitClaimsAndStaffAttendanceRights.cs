using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class SplitClaimsAndStaffAttendanceRights : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Each of these used to be one switch for several actions. A role that held the old switch keeps doing everything it did,
            // by being given the new, narrower ones; they can be taken away role by role afterwards. Safe to repeat.
            foreach (var (old, added) in new[]
            {
                ("staffAttendance.edit", new[] { "staffAttendance.remove" }),
                ("claims.edit", new[] { "claims.submit", "claims.reopen", "claims.delete" }),
                ("claims.lpos", new[] { "claims.lpos.add", "claims.lpos.delete" }),
            })
            {
                foreach (var key in added)
                {
                    migrationBuilder.Sql($@"INSERT INTO [RolePermissions] ([RoleId], [PermissionKey])
                        SELECT p.[RoleId], N'{key}' FROM [RolePermissions] p
                        WHERE p.[PermissionKey] = N'{old}'
                          AND NOT EXISTS (SELECT 1 FROM [RolePermissions] x WHERE x.[RoleId] = p.[RoleId] AND x.[PermissionKey] = N'{key}');");
                }
            }
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"DELETE FROM [RolePermissions] WHERE [PermissionKey] IN (N'staffAttendance.remove', N'claims.submit', N'claims.reopen', N'claims.delete', N'claims.lpos.add', N'claims.lpos.delete');");
        }
    }
}
