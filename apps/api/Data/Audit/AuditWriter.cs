using System.Text.Json;
using HrPayroll.Api.Data.Entities;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Data.Audit;

/// <summary>
/// Inserts the log rows with a plain INSERT. EF cannot do it: it sends several rows as a MERGE, which an append-only
/// ledger table refuses because a MERGE could also update.
/// </summary>
internal static class AuditWriter
{
    private const string Events = """
        INSERT INTO [audit].[AuditLogs] ([TimestampUtc], [ActorUsername], [ActorUserId], [IpAddress], [UserAgent], [ActorRole], [CorrelationId], [Action], [EntityType], [EntityId], [DetailsJson])
        SELECT j.[TimestampUtc], j.[ActorUsername], j.[ActorUserId], j.[IpAddress], j.[UserAgent], j.[ActorRole], j.[CorrelationId], j.[Action], j.[EntityType], j.[EntityId], j.[DetailsJson]
        FROM OPENJSON(@rows) r
        CROSS APPLY OPENJSON(r.[value]) WITH (
            [TimestampUtc] datetime2, [ActorUsername] nvarchar(50), [ActorUserId] int, [IpAddress] nvarchar(45), [UserAgent] nvarchar(300), [ActorRole] nvarchar(50), [CorrelationId] nvarchar(64),
            [Action] nvarchar(50), [EntityType] nvarchar(50), [EntityId] nvarchar(50), [DetailsJson] nvarchar(max)) j
        ORDER BY CAST(r.[key] AS int);
        """;

    private const string Changes = """
        INSERT INTO [audit].[DataChanges] ([TimestampUtc], [ActorUsername], [ActorUserId], [IpAddress], [UserAgent], [ActorRole], [CorrelationId], [Operation], [EntityType], [EntityId], [ChangesJson])
        SELECT j.[TimestampUtc], j.[ActorUsername], j.[ActorUserId], j.[IpAddress], j.[UserAgent], j.[ActorRole], j.[CorrelationId], j.[Operation], j.[EntityType], j.[EntityId], j.[ChangesJson]
        FROM OPENJSON(@rows) r
        CROSS APPLY OPENJSON(r.[value]) WITH (
            [TimestampUtc] datetime2, [ActorUsername] nvarchar(50), [ActorUserId] int, [IpAddress] nvarchar(45), [UserAgent] nvarchar(300), [ActorRole] nvarchar(50), [CorrelationId] nvarchar(64),
            [Operation] nvarchar(10), [EntityType] nvarchar(60), [EntityId] nvarchar(100), [ChangesJson] nvarchar(max)) j
        ORDER BY CAST(r.[key] AS int);
        """;

    public static Task WriteAsync(DbContext db, IReadOnlyList<AuditLog> rows, CancellationToken ct) => InsertAsync(db, Events, rows, ct);

    public static Task WriteAsync(DbContext db, IReadOnlyList<DataChange> rows, CancellationToken ct) => InsertAsync(db, Changes, rows, ct);

    private static async Task InsertAsync<T>(DbContext db, string sql, IReadOnlyList<T> rows, CancellationToken ct)
    {
        if (rows.Count == 0) return;
        var json = new SqlParameter("@rows", System.Data.SqlDbType.NVarChar, -1) { Value = JsonSerializer.Serialize(rows) };
        try
        {
            await db.Database.ExecuteSqlRawAsync(sql, [json], ct);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // The same exception any other failed save raises, so callers' conflict handling still applies.
            throw new DbUpdateException("The audit log could not be written.", e);
        }
    }
}
