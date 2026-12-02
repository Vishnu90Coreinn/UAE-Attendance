namespace HrPayroll.Api.Data.Entities;

/// <summary>A named thing somebody did, such as PayrollFinalised. Rows can only be added (see the AuditLedger migration).</summary>
public class AuditLog
{
    public long Id { get; set; }
    public DateTime TimestampUtc { get; set; }
    public string? ActorUsername { get; set; }
    public int? ActorUserId { get; set; }
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }

    /// <summary>The role held when it was done, which may not be the role held today.</summary>
    public string? ActorRole { get; set; }
    public string? CorrelationId { get; set; }
    public string Action { get; set; } = "";
    public string? EntityType { get; set; }
    public string? EntityId { get; set; }
    public string? DetailsJson { get; set; }
}

/// <summary>
/// One record that was added, changed or deleted, with its old and new values. Written by <see cref="AppDbContext"/> itself,
/// so a new feature cannot forget it. Rows can only be added.
/// </summary>
public class DataChange
{
    public long Id { get; set; }
    public DateTime TimestampUtc { get; set; }
    public string? ActorUsername { get; set; }
    public int? ActorUserId { get; set; }
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }

    /// <summary>The role held when it was done, which may not be the role held today.</summary>
    public string? ActorRole { get; set; }

    /// <summary>The same for every row one request wrote, including its <see cref="AuditLog"/> rows.</summary>
    public string? CorrelationId { get; set; }

    public string Operation { get; set; } = "";
    public string EntityType { get; set; } = "";
    public string EntityId { get; set; } = "";

    /// <summary><c>{"subject": {...}, "changes": {"field": {"old": ..., "new": ...}}}</c>.</summary>
    public string ChangesJson { get; set; } = "";
}

public static class DataOperations
{
    public const string Added = "Added";
    public const string Changed = "Changed";
    public const string Deleted = "Deleted";
}
