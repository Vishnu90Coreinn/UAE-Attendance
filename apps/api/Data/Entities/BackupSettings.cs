namespace HrPayroll.Api.Data.Entities;

/// <summary>Where backups are written, when an Administrator has chosen a folder. At most one row (<c>Id = 1</c>).</summary>
public class BackupSettings
{
    public const int SingletonId = 1;
    public const int FolderMaxLength = 260;

    public int Id { get; set; }
    public string? Folder { get; set; }
}
