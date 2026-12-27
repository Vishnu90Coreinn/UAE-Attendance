using System.Globalization;

namespace HrPayroll.Api.Services;

/// <summary>A backup file waiting in the backup folder. <c>Sha256</c> comes from a <c>name.sha256</c> file beside it, when there is one.</summary>
public sealed record BackupFile(string Name, long SizeBytes, DateTime ModifiedUtc, bool Ready, string? Sha256);

/// <summary>
/// Reads the backup folder: <c>Backups:Path</c>, or <c>App_Data/backups</c> under the site. It only reads; whatever makes
/// the backups writes them there. A file is only ever named by one the folder itself lists, never by a path from a request.
/// </summary>
public sealed class BackupStore(IConfiguration configuration, IHostEnvironment environment)
{
    private static readonly string[] Extensions = [".bak", ".zip"];

    public string Folder => configuration["Backups:Path"] is { Length: > 0 } path
        ? Path.GetFullPath(path, environment.ContentRootPath)
        : Path.Combine(environment.ContentRootPath, "App_Data", "backups");

    public bool FolderExists => Directory.Exists(Folder);

    public List<BackupFile> List() => FolderExists
        ? new DirectoryInfo(Folder).EnumerateFiles()
            .Where(f => Extensions.Contains(f.Extension, StringComparer.OrdinalIgnoreCase))
            .OrderByDescending(f => f.LastWriteTimeUtc).ThenBy(f => f.Name, StringComparer.Ordinal)
            .Select(f => new BackupFile(f.Name, f.Length, f.LastWriteTimeUtc, IsComplete(f), Checksum(f)))
            .ToList()
        : [];

    /// <summary>The file of that exact name, if the folder lists it and nothing is still writing it.</summary>
    public FileInfo? Find(string name) => List().FirstOrDefault(f => f.Ready && string.Equals(f.Name, name, StringComparison.Ordinal)) is { } found
        ? new FileInfo(Path.Combine(Folder, found.Name))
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
