using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AllowCustomRoles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Users_Role",
                table: "Users");

            migrationBuilder.AlterColumn<string>(
                name: "Role",
                table: "Users",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: false,
                collation: "SQL_Latin1_General_CP1_CI_AS",
                oldClrType: typeof(string),
                oldType: "nvarchar(20)",
                oldMaxLength: 20);

            migrationBuilder.AlterColumn<string>(
                name: "Name",
                table: "Roles",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: false,
                collation: "SQL_Latin1_General_CP1_CI_AS",
                oldClrType: typeof(string),
                oldType: "nvarchar(20)",
                oldMaxLength: 20,
                oldCollation: "SQL_Latin1_General_CP1_CI_AS");

            migrationBuilder.AddColumn<bool>(
                name: "IsReadOnly",
                table: "Roles",
                type: "bit",
                nullable: false,
                defaultValue: false);

            // The Partner was read-only because of its name; now the role says so.
            migrationBuilder.Sql("UPDATE [Roles] SET [IsReadOnly] = 1 WHERE [Name] = N'Viewer';");

            // A user's role must be one that exists, and renaming a role carries its users with it.
            migrationBuilder.Sql("ALTER TABLE [Users] ADD CONSTRAINT [FK_Users_Roles_Role] FOREIGN KEY ([Role]) REFERENCES [Roles] ([Name]) ON UPDATE CASCADE;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Going back fails, on purpose, while any account holds a role that is not one of the original six.
            migrationBuilder.Sql("ALTER TABLE [Users] DROP CONSTRAINT [FK_Users_Roles_Role];");

            migrationBuilder.DropColumn(
                name: "IsReadOnly",
                table: "Roles");

            migrationBuilder.AlterColumn<string>(
                name: "Role",
                table: "Users",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "nvarchar(50)",
                oldMaxLength: 50,
                oldCollation: "SQL_Latin1_General_CP1_CI_AS");

            migrationBuilder.AlterColumn<string>(
                name: "Name",
                table: "Roles",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                collation: "SQL_Latin1_General_CP1_CI_AS",
                oldClrType: typeof(string),
                oldType: "nvarchar(50)",
                oldMaxLength: 50,
                oldCollation: "SQL_Latin1_General_CP1_CI_AS");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Users_Role",
                table: "Users",
                sql: "[Role] IN ('Administrator', 'Manager', 'Supervisor', 'HR', 'Viewer', 'Employee')");
        }
    }
}
