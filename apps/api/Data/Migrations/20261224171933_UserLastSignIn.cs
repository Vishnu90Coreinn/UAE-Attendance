using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class UserLastSignIn : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "LastSignInUtc",
                table: "Users",
                type: "datetime2",
                nullable: true);

            // Without this every existing account would read as never signed in; the audit log already knows.
            migrationBuilder.Sql("""
                UPDATE u SET LastSignInUtc = a.LastUtc
                FROM Users u
                JOIN (SELECT EntityId, MAX(TimestampUtc) AS LastUtc FROM audit.AuditLogs
                      WHERE Action = N'LoginSucceeded' AND EntityType = N'User' GROUP BY EntityId) a
                    ON a.EntityId = CONVERT(nvarchar(20), u.Id);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "LastSignInUtc",
                table: "Users");
        }
    }
}
