using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ProjectType : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsBalustrade",
                table: "SiteProjects",
                type: "bit",
                nullable: false,
                defaultValue: false);

            // Projects already claimed in running metres, or whose latest report lists apartments, are the balustrade ones.
            // Any square-metre LPO keeps a project as it was: glass, shutters and frames.
            migrationBuilder.Sql(
                """
                UPDATE p SET IsBalustrade = 1 FROM SiteProjects p
                WHERE NOT EXISTS (SELECT 1 FROM ProgressLpos l WHERE l.ProjectId = p.Id AND l.Unit = 'SQM')
                  AND (EXISTS (SELECT 1 FROM ProgressLpos l WHERE l.ProjectId = p.Id AND l.Unit = 'LM')
                    OR EXISTS (SELECT 1 FROM SiteProgressApartments a WHERE a.ReportId =
                        (SELECT TOP 1 r.Id FROM SiteProgressReports r WHERE r.ProjectId = p.Id ORDER BY r.ReportDate DESC)));
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "IsBalustrade",
                table: "SiteProjects");
        }
    }
}
