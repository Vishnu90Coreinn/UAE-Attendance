namespace HrPayroll.Api.Data.Entities;

/// <summary>What a backup holds. The files are the uploaded receipts and documents; everything else is in the database.</summary>
public static class BackupContents
{
    public const string Full = "Full";
    public const string Database = "Database";
    public const string Files = "Files";
    public static readonly string[] All = [Full, Database, Files];
}

public static class BackupFrequencies
{
    public const string Daily = "Daily";
    public const string Weekly = "Weekly";
    public static readonly string[] All = [Daily, Weekly];
}

/// <summary>Where backups go and when they are made by themselves. At most one row (<c>Id = 1</c>); without it, these defaults apply.</summary>
public class BackupSettings
{
    public const int SingletonId = 1;
    public const int FolderMaxLength = 260;
    public const int MaxKeep = 100;

    public int Id { get; set; }
    /// <summary>Null for the default folder.</summary>
    public string? Folder { get; set; }
    public bool ScheduleEnabled { get; set; } = true;
    public string Frequency { get; set; } = BackupFrequencies.Daily;
    /// <summary>For a weekly backup; 0 is Sunday.</summary>
    public int DayOfWeek { get; set; }
    /// <summary>UAE time.</summary>
    public TimeOnly Time { get; set; } = new(2, 0);
    public string Contents { get; set; } = BackupContents.Full;
    /// <summary>How many scheduled backups to keep. Ones made by hand are never removed.</summary>
    public int Keep { get; set; } = 5;

    /// <summary>Scheduled times up to here have been dealt with.</summary>
    public DateTime? ScheduledThroughUtc { get; set; }
    public DateTime? LastRunUtc { get; set; }
    public string? LastRunFile { get; set; }
    public string? LastRunError { get; set; }
}
