using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ProgressClaims : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ProgressLpos",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ProjectId = table.Column<int>(type: "int", nullable: false),
                    ClientId = table.Column<int>(type: "int", nullable: false),
                    LpoNumber = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    LpoDate = table.Column<DateOnly>(type: "date", nullable: true),
                    SectionTitle = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    Scope = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    LpoQty = table.Column<decimal>(type: "decimal(14,2)", precision: 14, scale: 2, nullable: false),
                    Rate = table.Column<decimal>(type: "decimal(14,2)", precision: 14, scale: 2, nullable: false),
                    Stage1Label = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    Stage1Percent = table.Column<decimal>(type: "decimal(5,2)", precision: 5, scale: 2, nullable: false),
                    Stage2Label = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    DefaultWidth = table.Column<int>(type: "int", nullable: false),
                    DefaultHeight = table.Column<int>(type: "int", nullable: false),
                    Reviewer = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProgressLpos", x => x.Id);
                    table.CheckConstraint("CK_ProgressLpos_Figures", "[LpoQty] > 0 AND [Rate] > 0 AND [Stage1Percent] > 0 AND [Stage1Percent] < 100 AND [DefaultWidth] > 0 AND [DefaultHeight] > 0");
                    table.ForeignKey(
                        name: "FK_ProgressLpos_InvoiceClients_ClientId",
                        column: x => x.ClientId,
                        principalTable: "InvoiceClients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ProgressLpos_SiteProjects_ProjectId",
                        column: x => x.ProjectId,
                        principalTable: "SiteProjects",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ProgressClaims",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    LpoId = table.Column<int>(type: "int", nullable: false),
                    Sequence = table.Column<int>(type: "int", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: false),
                    ClaimDate = table.Column<DateOnly>(type: "date", nullable: false),
                    ClaimMonth = table.Column<DateOnly>(type: "date", nullable: false),
                    SnapshotJson = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    SubmittedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    SubmittedBy = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    PcRef = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    CertifiedDate = table.Column<DateOnly>(type: "date", nullable: true),
                    CertifiedQty1 = table.Column<decimal>(type: "decimal(14,2)", precision: 14, scale: 2, nullable: true),
                    CertifiedQty2 = table.Column<decimal>(type: "decimal(14,2)", precision: 14, scale: 2, nullable: true),
                    CertifiedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CertifiedBy = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    InvoiceId = table.Column<int>(type: "int", nullable: true),
                    CreatedBy = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProgressClaims", x => x.Id);
                    table.CheckConstraint("CK_ProgressClaims_Certified", "([CertifiedQty1] IS NULL OR [CertifiedQty1] >= 0) AND ([CertifiedQty2] IS NULL OR [CertifiedQty2] >= 0)");
                    table.ForeignKey(
                        name: "FK_ProgressClaims_Invoices_InvoiceId",
                        column: x => x.InvoiceId,
                        principalTable: "Invoices",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_ProgressClaims_ProgressLpos_LpoId",
                        column: x => x.LpoId,
                        principalTable: "ProgressLpos",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ProgressItemTypes",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    LpoId = table.Column<int>(type: "int", nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Width = table.Column<int>(type: "int", nullable: false),
                    Height = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProgressItemTypes", x => x.Id);
                    table.CheckConstraint("CK_ProgressItemTypes_Size", "[Width] > 0 AND [Height] > 0");
                    table.ForeignKey(
                        name: "FK_ProgressItemTypes_ProgressLpos_LpoId",
                        column: x => x.LpoId,
                        principalTable: "ProgressLpos",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "ProgressClaimLines",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ClaimId = table.Column<int>(type: "int", nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    Floor = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    ItemCode = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    AlignedQty = table.Column<int>(type: "int", nullable: false),
                    InstalledQty = table.Column<int>(type: "int", nullable: false),
                    Width = table.Column<int>(type: "int", nullable: false),
                    Height = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProgressClaimLines", x => x.Id);
                    table.CheckConstraint("CK_ProgressClaimLines_Figures", "[AlignedQty] >= 0 AND [InstalledQty] >= 0 AND [Width] > 0 AND [Height] > 0");
                    table.ForeignKey(
                        name: "FK_ProgressClaimLines_ProgressClaims_ClaimId",
                        column: x => x.ClaimId,
                        principalTable: "ProgressClaims",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ProgressClaimLines_ClaimId_Floor_ItemCode",
                table: "ProgressClaimLines",
                columns: new[] { "ClaimId", "Floor", "ItemCode" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ProgressClaims_InvoiceId",
                table: "ProgressClaims",
                column: "InvoiceId");

            migrationBuilder.CreateIndex(
                name: "IX_ProgressClaims_LpoId_Sequence",
                table: "ProgressClaims",
                columns: new[] { "LpoId", "Sequence" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ProgressItemTypes_LpoId_Code",
                table: "ProgressItemTypes",
                columns: new[] { "LpoId", "Code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ProgressLpos_ClientId",
                table: "ProgressLpos",
                column: "ClientId");

            migrationBuilder.CreateIndex(
                name: "IX_ProgressLpos_LpoNumber",
                table: "ProgressLpos",
                column: "LpoNumber",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ProgressLpos_ProjectId",
                table: "ProgressLpos",
                column: "ProjectId");

            // Managers run progress claims; HR (the accountant) and partners read and download them.
            foreach (var (role, keys) in new[]
            {
                ("Manager", new[] { "claims.view", "claims.export", "claims.edit", "claims.certify", "claims.lpos" }),
                ("HR", new[] { "claims.view", "claims.export" }),
                ("Viewer", new[] { "claims.view", "claims.export" }),
            })
            {
                foreach (var key in keys)
                {
                    // A database without role permissions yet (production before them) grants nothing here.
                    migrationBuilder.Sql($@"IF OBJECT_ID(N'[RolePermissions]') IS NOT NULL EXEC(N'INSERT INTO [RolePermissions] ([RoleId], [PermissionKey])
                        SELECT r.[Id], N''{key}'' FROM [Roles] r
                        WHERE r.[Name] = N''{role}'' AND NOT EXISTS (SELECT 1 FROM [RolePermissions] p WHERE p.[RoleId] = r.[Id] AND p.[PermissionKey] = N''{key}'')');");
                }
            }
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"IF OBJECT_ID(N'[RolePermissions]') IS NOT NULL EXEC(N'DELETE FROM [RolePermissions] WHERE [PermissionKey] LIKE N''claims.%''');");
            migrationBuilder.DropTable(
                name: "ProgressClaimLines");

            migrationBuilder.DropTable(
                name: "ProgressItemTypes");

            migrationBuilder.DropTable(
                name: "ProgressClaims");

            migrationBuilder.DropTable(
                name: "ProgressLpos");
        }
    }
}
