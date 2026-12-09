using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Data.SqlClient;

// Audit-only probe. Fixed allowlisted LocalDB database; no SQL supplied by command line.
// All statements are SELECT; hashes are calculated inside SQL so audit text/row data is never output.
const string AuditDatabase = "HrPayroll_AuditExec_20261126_mwxki4kz";
if (args.Length != 1 || args[0].Length > 80 || args[0].Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('-' or '_')))
{
    Console.Error.WriteLine("Usage: SqlSnapshotProbe <safe-label> (fixed audit database only)");
    return 2;
}
var cs = new SqlConnectionStringBuilder
{
    DataSource = @"(localdb)\MSSQLLocalDB",
    InitialCatalog = AuditDatabase,
    IntegratedSecurity = true,
    TrustServerCertificate = true,
    ApplicationName = "AuditReadOnlySnapshotProbe",
    ApplicationIntent = ApplicationIntent.ReadOnly,
    ConnectTimeout = 15,
};
if (!string.Equals(cs.InitialCatalog, AuditDatabase, StringComparison.Ordinal)) throw new InvalidOperationException("Database guard failed.");
await using var db = new SqlConnection(cs.ConnectionString);
await db.OpenAsync();
await using (var verify = new SqlCommand("SELECT DB_NAME();", db))
{
    if (!string.Equals((string?)await verify.ExecuteScalarAsync(), AuditDatabase, StringComparison.Ordinal))
        throw new InvalidOperationException("Connected database is outside the exact audit allowlist.");
}
var startedUtc = DateTimeOffset.UtcNow;
var migrations = new List<string>();
await using (var cmd = new SqlCommand("SELECT MigrationId FROM dbo.__EFMigrationsHistory ORDER BY MigrationId;", db))
await using (var r = await cmd.ExecuteReaderAsync())
    while (await r.ReadAsync()) migrations.Add(r.GetString(0));
var userGroups = new List<object>();
// Explicit metadata only: never select username, hash, credentials or individual user records.
await using (var cmd = new SqlCommand("SELECT Role, IsActive, COUNT_BIG(*) FROM dbo.Users GROUP BY Role, IsActive ORDER BY Role, IsActive;", db))
await using (var r = await cmd.ExecuteReaderAsync())
    while (await r.ReadAsync()) userGroups.Add(new { role = r.GetString(0), active = r.GetBoolean(1), count = r.GetInt64(2) });
var tables = new List<object>();
foreach (var table in new[] { "LedgerAccounts", "Journals", "JournalLines", "AuditLogs" })
{
    // Identifier comes only from the constant table allowlist above, never from args/input.
    var rows = new List<object>();
    using var digest = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
    var sql = $"SELECT t.Id, HASHBYTES('SHA2_256', CONVERT(varbinary(max), (SELECT t.* FOR JSON PATH, INCLUDE_NULL_VALUES, WITHOUT_ARRAY_WRAPPER))) FROM dbo.[{table}] AS t ORDER BY t.Id;";
    await using (var cmd = new SqlCommand(sql, db) { CommandTimeout = 30 })
    await using (var r = await cmd.ExecuteReaderAsync())
    {
        while (await r.ReadAsync())
        {
            var id = Convert.ToInt64(r.GetValue(0), CultureInfo.InvariantCulture);
            var hash = Convert.ToHexString(r.GetFieldValue<byte[]>(1)).ToLowerInvariant();
            digest.AppendData(Encoding.UTF8.GetBytes($"{id}:{hash}\n"));
            rows.Add(new { id, sha256 = hash });
        }
    }
    object? identityCurrent;
    await using (var cmd = new SqlCommand($"SELECT CONVERT(bigint, IDENT_CURRENT('dbo.{table}'));", db))
        identityCurrent = await cmd.ExecuteScalarAsync();
    tables.Add(new { table, count = rows.Count, identityCurrent = identityCurrent is DBNull ? null : identityCurrent,
        orderedRowsSha256 = Convert.ToHexString(digest.GetHashAndReset()).ToLowerInvariant(), rows });
}
Console.WriteLine(JsonSerializer.Serialize(new
{
    label = args[0], database = db.Database, server = cs.DataSource,
    startedUtc, completedUtc = DateTimeOffset.UtcNow,
    readOnlyStatements = true, consistency = "Sequential SELECTs; caller must provide quiescent before/after window. No cross-table atomic snapshot claimed.",
    migrationCount = migrations.Count, migrations, userGroups, tables,
}, new JsonSerializerOptions { WriteIndented = true }));
return 0;
