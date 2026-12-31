using System.IO.Compression;
using System.Security.Cryptography;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using Microsoft.Data.SqlClient;

namespace HrPayroll.Api.Services;

/// <summary>Writes the database to a file. The file is written by SQL Server itself, so it must run on this machine.</summary>
public interface IDatabaseBackup
{
    /// <summary>False when SQL Server wrote the file but this login may not ask it to read the file back and check it.</summary>
    Task<bool> WriteAsync(string path, CancellationToken ct);
}

public sealed class SqlDatabaseBackup(IConfiguration configuration) : IDatabaseBackup
{
    public async Task<bool> WriteAsync(string path, CancellationToken ct)
    {
        await using var connection = new SqlConnection(configuration.GetConnectionString("Default"));
        await connection.OpenAsync(ct);
        // COPY_ONLY leaves any backup schedule of the server's own as it was.
        await RunAsync(connection, "BACKUP DATABASE @database TO DISK = @path WITH COPY_ONLY, INIT, CHECKSUM", path, ct);
        try
        {
            await RunAsync(connection, "RESTORE VERIFYONLY FROM DISK = @path WITH CHECKSUM", path, ct);
            return true;
        }
        catch (SqlException e) when (e.Errors.Cast<SqlError>().Any(x => x.Number is 262 or 3110))   // no permission to check
        {
            return false;
        }
    }

    private static async Task RunAsync(SqlConnection connection, string sql, string path, CancellationToken ct)
    {
        await using var command = new SqlCommand(sql, connection) { CommandTimeout = 0 };
        command.Parameters.AddWithValue("@database", connection.Database);
        command.Parameters.AddWithValue("@path", path);
        await command.ExecuteNonQueryAsync(ct);
    }
}

/// <summary>What the latest backup is doing or did. Kept in memory: after a restart of the site it starts empty.</summary>
public sealed record BackupRun(bool Running, string Step, DateTime StartedUtc, DateTime? FinishedUtc, string? FileName, string? Error, string? Warning, bool Scheduled = false);

/// <summary>
/// Makes one backup at a time, in the background: the database, the uploaded files or both (the database first, so no
/// receipt it mentions is missed), in one zip file with its checksum beside it.
/// </summary>
public sealed class BackupRunner(IServiceScopeFactory scopes, IConfiguration configuration, IHostEnvironment environment,
    IHostApplicationLifetime lifetime, TimeProvider time, ILogger<BackupRunner> logger)
{
    private readonly Lock _gate = new();
    private BackupRun? _latest;
    private Task _work = Task.CompletedTask;

    public BackupRun? Latest { get { lock (_gate) return _latest; } }

    /// <summary>For tests: completes when the backup under way has finished.</summary>
    public Task Completion { get { lock (_gate) return _work; } }

    /// <summary>Scheduled backups and ones made by hand are told apart by name, so that only the former are ever removed.</summary>
    public string Prefix(bool scheduled) => $"{new SqlConnectionStringBuilder(configuration.GetConnectionString("Default")).InitialCatalog}_{(scheduled ? "auto" : "manual")}_";

    /// <summary>False if one is already running.</summary>
    public bool Start(string folder, string contents, string actor, bool scheduled = false)
    {
        lock (_gate)
        {
            if (_latest is { Running: true }) return false;
            var started = time.GetUtcNow().UtcDateTime;
            _latest = new(true, "Starting", started, null, null, null, null, scheduled);
            _work = Task.Run(() => RunAsync(folder, contents, actor, scheduled, started));
            return true;
        }
    }

    private void Set(Func<BackupRun, BackupRun> change) { lock (_gate) _latest = change(_latest!); }

    private async Task RunAsync(string folder, string contents, string actor, bool scheduled, DateTime started)
    {
        // The name carries UAE time, which is what the people reading the list use.
        // A second one within the same second takes the next free second, keeping the format that pruning reads.
        string NameAt(DateTime at) => $"{Prefix(scheduled)}{contents.ToLowerInvariant()}_{at.AddHours(4):yyyy-MM-dd_HHmmss}.zip";
        var stamp = started;
        while (File.Exists(Path.Combine(folder, NameAt(stamp)))) stamp = stamp.AddSeconds(1);
        var name = NameAt(stamp);
        var zip = Path.Combine(folder, name);
        var partial = zip + ".partial";
        var database = Path.Combine(folder, Path.GetFileNameWithoutExtension(name) + ".bak.tmp");
        var ct = lifetime.ApplicationStopping;
        string? warning = null, error = null;
        try
        {
            Directory.CreateDirectory(folder);
            await using var scope = scopes.CreateAsyncScope();

            // Only one runs at a time, so anything half-written was left by a site that stopped part way.
            foreach (var left in Directory.EnumerateFiles(folder).Where(f => f.EndsWith(".bak.tmp", StringComparison.Ordinal) || f.EndsWith(".zip.partial", StringComparison.Ordinal)))
                TryDelete(left);

            var withDatabase = contents != BackupContents.Files;
            if (withDatabase)
            {
                Set(r => r with { Step = "Backing up the database" });
                if (!await scope.ServiceProvider.GetRequiredService<IDatabaseBackup>().WriteAsync(database, ct))
                    warning = "Backup made. SQL Server's own read-back check was skipped, because the app's database login is not allowed to run it.";
            }

            Set(r => r with { Step = "Zipping" });
            var files = await ZipAsync(partial, withDatabase ? database : null, contents != BackupContents.Database, ct);
            if (contents == BackupContents.Files && files == 0) warning = "There are no uploaded files yet, so the zip is empty.";

            Set(r => r with { Step = "Calculating the checksum" });
            await using (var stream = File.OpenRead(partial))
                await File.WriteAllTextAsync(zip + ".sha256", $"{Convert.ToHexString(await SHA256.HashDataAsync(stream, ct)).ToLowerInvariant()}  {name}\n", ct);
            File.Move(partial, zip);
        }
        catch (Exception e)
        {
            logger.LogError(e, "Backup to {Folder} failed", folder);
            // Only Administrators see this, and the server's own words ("Access is denied") are what they need.
            error = e is SqlException or IOException or UnauthorizedAccessException ? e.Message : "The backup failed. The site's log has the details.";
            TryDelete(zip + ".sha256");
        }
        finally
        {
            TryDelete(database);
            TryDelete(partial);
        }

        try
        {
            await using var scope = scopes.CreateAsyncScope();
            scope.ServiceProvider.GetRequiredService<IAuditLogger>().Write(error is null ? "BackupCompleted" : "BackupFailed", actor, details: new { file = name, folder, error });
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().SaveChangesAsync(CancellationToken.None);
        }
        catch (Exception e)
        {
            logger.LogError(e, "The backup finished but could not be written to the audit log");
        }
        Set(r => r with { Running = false, Step = error is null ? "Finished" : "Failed", FinishedUtc = time.GetUtcNow().UtcDateTime, FileName = error is null ? name : null, Error = error, Warning = error is null ? warning : null });
    }

    /// <summary>Returns how many uploaded files went in.</summary>
    private async Task<int> ZipAsync(string target, string? database, bool withFiles, CancellationToken ct)
    {
        var receipts = Path.GetFullPath(configuration["Finance:ReceiptsPath"] is { Length: > 0 } path ? path : Path.Combine(environment.ContentRootPath, "App_Data", "receipts"));
        await using var output = new FileStream(target, FileMode.Create, FileAccess.Write, FileShare.None);
        using var zip = new ZipArchive(output, ZipArchiveMode.Create);
        if (database is not null) await AddAsync(zip, database, "database/HrPayroll.bak", ct);
        var count = 0;
        if (!withFiles || !Directory.Exists(receipts)) return count;
        foreach (var file in Directory.EnumerateFiles(receipts, "*", SearchOption.AllDirectories))
        {
            try
            {
                await AddAsync(zip, file, "receipts/" + Path.GetRelativePath(receipts, file).Replace('\\', '/'), ct);
                count++;
            }
            catch (FileNotFoundException)
            {
                // Removed since it was listed: the app deletes a file only when its record did not save.
            }
        }
        return count;
    }

    private static async Task AddAsync(ZipArchive zip, string file, string entry, CancellationToken ct)
    {
        await using var input = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read);
        await using var output = zip.CreateEntry(entry, CompressionLevel.Fastest).Open();
        await input.CopyToAsync(output, ct);
    }

    private void TryDelete(string path)
    {
        try { File.Delete(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { logger.LogWarning(e, "Could not remove {Path}", path); }
    }
}
