using System.Globalization;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services;

/// <summary>A backup file waiting in the backup folder. <c>Sha256</c> comes from a <c>name.sha256</c> file beside it, when there is one.</summary>
public sealed record BackupFile(string Name, long SizeBytes, DateTime ModifiedUtc, bool Ready, string? Sha256);

/// <summary>
/// The backup folder: the one an Administrator saved, else <c>Backups:Path</c>, else <c>App_Data/backups</c> under the
/// site. A file is only ever named by one the folder itself lists, never by a path from a request.
/// </summary>
public sealed class BackupStore(IConfiguration configuration, IHostEnvironment environment)
{
    private static readonly string[] Extensions = [".bak", ".zip"];
    private static readonly StringComparison PathComparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;

    public string DefaultFolder => configuration["Backups:Path"] is { Length: > 0 } path
        ? Path.GetFullPath(path, environment.ContentRootPath)
        : Path.Combine(environment.ContentRootPath, "App_Data", "backups");

    private string ReceiptsFolder => Path.GetFullPath(configuration["Finance:ReceiptsPath"] is { Length: > 0 } path
        ? path : Path.Combine(environment.ContentRootPath, "App_Data", "receipts"));

    public async Task<BackupSettings> SettingsAsync(AppDbContext db, CancellationToken ct) =>
        await db.BackupSettings.AsNoTracking().SingleOrDefaultAsync(s => s.Id == BackupSettings.SingletonId, ct)
            ?? new BackupSettings { Id = BackupSettings.SingletonId };

    public string FolderOf(BackupSettings settings) => settings.Folder is { Length: > 0 } chosen ? chosen : DefaultFolder;

    public async Task<string> FolderAsync(AppDbContext db, CancellationToken ct) => FolderOf(await SettingsAsync(db, ct));

    /// <summary>
    /// The folder as it will be saved, or why it cannot be used. It is created if missing, and must be writable. It is
    /// never a network share, a drive's root, the receipts folder, or part of the site other than App_Data: a release
    /// empties the rest of the site, and the web server would hand files there to anyone.
    /// </summary>
    public (string? Folder, string? Error) Prepare(string typed)
    {
        var path = typed.Trim();
        if (path.Length > BackupSettings.FolderMaxLength) return (null, "Use a shorter folder path.");
        if (path.StartsWith(@"\\", StringComparison.Ordinal) || path.StartsWith("//", StringComparison.Ordinal)) return (null, "Choose a folder on the server itself, not a network share.");
        if (!Path.IsPathFullyQualified(path)) return (null, OperatingSystem.IsWindows() ? @"Type the full path, such as D:\Backups\HrPayroll." : "Type the full path of the folder.");
        var full = Path.TrimEndingDirectorySeparator(Path.GetFullPath(path));
        if (string.Equals(full, Path.TrimEndingDirectorySeparator(Path.GetPathRoot(full)!), PathComparison) || full.Length == 0)
            return (null, "Choose a folder, not the whole drive.");
        var site = Path.GetFullPath(environment.ContentRootPath);
        if (Within(full, site) && !Within(full, Path.Combine(site, "App_Data"))) return (null, "Inside the site, only a folder under App_Data can be used. A folder outside the site is better.");
        if (Within(full, ReceiptsFolder)) return (null, "The backup folder cannot be inside the receipts folder.");
        try
        {
            Directory.CreateDirectory(full);
            var probe = Path.Combine(full, $".write-test-{Guid.NewGuid():N}");
            File.WriteAllText(probe, "");
            File.Delete(probe);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return (null, "The site cannot write to that folder. Give its application pool account permission, then save again.");
        }
        return (full, null);
    }

    private static bool Within(string path, string folder)
    {
        var parent = Path.TrimEndingDirectorySeparator(Path.GetFullPath(folder));
        return string.Equals(path, parent, PathComparison) || path.StartsWith(parent + Path.DirectorySeparatorChar, PathComparison);
    }

    public List<BackupFile> List(string folder) => Directory.Exists(folder)
        ? new DirectoryInfo(folder).EnumerateFiles()
            .Where(f => Extensions.Contains(f.Extension, StringComparer.OrdinalIgnoreCase))
            .OrderByDescending(f => f.LastWriteTimeUtc).ThenBy(f => f.Name, StringComparer.Ordinal)
            .Select(f => new BackupFile(f.Name, f.Length, f.LastWriteTimeUtc, IsComplete(f), Checksum(f)))
            .ToList()
        : [];

    /// <summary>The file of that exact name, if the folder lists it and nothing is still writing it.</summary>
    public FileInfo? Find(string folder, string name) => List(folder).FirstOrDefault(f => f.Ready && string.Equals(f.Name, name, StringComparison.Ordinal)) is { } found
        ? new FileInfo(Path.Combine(folder, found.Name))
        : null;

    /// <summary>Whoever is still writing a file holds it open, so it cannot be opened for shared reading.</summary>
    private static bool IsComplete(FileInfo file)
    {
        try
        {
            using var stream = new FileStream(file.FullName, FileMode.Open, FileAccess.Read, FileShare.Read);
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    private static string? Checksum(FileInfo file)
    {
        var beside = file.FullName + ".sha256";
        if (!File.Exists(beside)) return null;
        var first = File.ReadLines(beside).FirstOrDefault()?.Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault();
        return first is { Length: 64 } && first.All(Uri.IsHexDigit) ? first.ToLower(CultureInfo.InvariantCulture) : null;
    }
}
