namespace HrPayroll.Api.Data.Entities;

/// <summary>Up to which day document reminders have been sent, so each is sent once. One row (<c>Id = 1</c>).</summary>
public class DocumentReminderState
{
    public const int SingletonId = 1;

    public int Id { get; set; }
    public DateOnly SentThrough { get; set; }
}
