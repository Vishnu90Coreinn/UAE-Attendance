using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ProtectRoleDelegation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("UPDATE [Roles] SET [AssignableByUserManagers] = 0 WHERE [Name] IN (N'Administrator', N'Manager', N'Employee');");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Keep the safer delegation settings when rolling back; previous per-role choices cannot be reconstructed.
        }
    }
}
