using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HrPayroll.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddAuditLedger : Migration
    {
        private const string Columns = "[Id], [TimestampUtc], [ActorUsername], [Action], [EntityType], [EntityId], [DetailsJson]";

        // Written in SQL because EF cannot declare ledger tables. Needs SQL Server 2022 or later.
        // An existing table cannot be turned into a ledger table, so the rows are copied into a new one. The old table is
        // kept, renamed, so nothing is lost.
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.EnsureSchema(name: "audit");

            migrationBuilder.Sql("""
                CREATE TABLE [audit].[AuditLogs] (
                    [Id] bigint IDENTITY(1,1) NOT NULL CONSTRAINT [PK_AuditLogs] PRIMARY KEY,
                    [TimestampUtc] datetime2 NOT NULL,
                    [ActorUsername] nvarchar(50) NULL,
                    [ActorUserId] int NULL,
                    [IpAddress] nvarchar(45) NULL,
                    [CorrelationId] nvarchar(64) NULL,
                    [Action] nvarchar(50) NOT NULL,
                    [EntityType] nvarchar(50) NULL,
                    [EntityId] nvarchar(50) NULL,
                    [DetailsJson] nvarchar(max) NULL
                ) WITH (LEDGER = ON (APPEND_ONLY = ON));
                """);
            migrationBuilder.Sql("CREATE INDEX [IX_AuditLogs_TimestampUtc] ON [audit].[AuditLogs] ([TimestampUtc]);");
            migrationBuilder.Sql("CREATE INDEX [IX_AuditLogs_EntityType_EntityId] ON [audit].[AuditLogs] ([EntityType], [EntityId]);");

            migrationBuilder.Sql($"""
                SET IDENTITY_INSERT [audit].[AuditLogs] ON;
                INSERT INTO [audit].[AuditLogs] ({Columns}) SELECT {Columns} FROM [dbo].[AuditLogs];
                SET IDENTITY_INSERT [audit].[AuditLogs] OFF;
                """);
            migrationBuilder.Sql("EXEC sp_rename N'[dbo].[AuditLogs]', N'AuditLogs_BeforeLedger';");

            migrationBuilder.Sql("""
                CREATE TABLE [audit].[DataChanges] (
                    [Id] bigint IDENTITY(1,1) NOT NULL CONSTRAINT [PK_DataChanges] PRIMARY KEY,
                    [TimestampUtc] datetime2 NOT NULL,
                    [ActorUsername] nvarchar(50) NULL,
                    [ActorUserId] int NULL,
                    [IpAddress] nvarchar(45) NULL,
                    [CorrelationId] nvarchar(64) NULL,
                    [Operation] nvarchar(10) NOT NULL,
                    [EntityType] nvarchar(60) NOT NULL,
                    [EntityId] nvarchar(100) NOT NULL,
                    [ChangesJson] nvarchar(max) NOT NULL
                ) WITH (LEDGER = ON (APPEND_ONLY = ON));
                """);
            migrationBuilder.Sql("CREATE INDEX [IX_DataChanges_TimestampUtc] ON [audit].[DataChanges] ([TimestampUtc]);");
            migrationBuilder.Sql("CREATE INDEX [IX_DataChanges_EntityType_EntityId] ON [audit].[DataChanges] ([EntityType], [EntityId]);");
            migrationBuilder.Sql("CREATE INDEX [IX_DataChanges_CorrelationId] ON [audit].[DataChanges] ([CorrelationId]);");
        }

        /// <summary>Puts the old table back with the events written since. The recorded old and new values are dropped.</summary>
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("EXEC sp_rename N'[dbo].[AuditLogs_BeforeLedger]', N'AuditLogs';");
            migrationBuilder.Sql($"""
                SET IDENTITY_INSERT [dbo].[AuditLogs] ON;
                INSERT INTO [dbo].[AuditLogs] ({Columns})
                    SELECT {Columns} FROM [audit].[AuditLogs] a WHERE NOT EXISTS (SELECT 1 FROM [dbo].[AuditLogs] o WHERE o.[Id] = a.[Id]);
                SET IDENTITY_INSERT [dbo].[AuditLogs] OFF;
                """);
            migrationBuilder.Sql("DROP TABLE [audit].[DataChanges];");
            migrationBuilder.Sql("DROP TABLE [audit].[AuditLogs];");
        }
    }
}
