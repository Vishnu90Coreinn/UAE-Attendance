namespace HrPayroll.Api.Dtos;

/// <summary>One partner's place in a year-end approval.</summary>
public sealed record FinYearApprovalPartner(
    int PartnerId, string Name, int? UserId, bool HasLogin, string Status, string? Method, DateTime? ApprovedUtc, string? RecordedBy, string? Note, int? ApprovalId, bool HasFile);

/// <summary>
/// Where a year stands with the partners. State is NotRequired (no active partners), None (nobody has been asked), Waiting,
/// Changed (the books moved after the request, so it has to be sent again) or Approved (every partner has).
/// </summary>
public sealed record FinYearApprovalResponse(
    int Year, string State, bool Required, bool YearOver, bool Closed, DateTime? RequestedUtc, string? RequestedBy,
    decimal? Revenue, decimal? Expenses, decimal? Net, IReadOnlyList<FinYearApprovalPartner> Partners, bool CanApprove, string? Message);

public sealed class FinYearApproveRequest
{
    public string? Password { get; set; }

    /// <summary>The partner's drawn signature as a PNG, base64 (a data URL is accepted). Required to approve in the app.</summary>
    public string? Signature { get; set; }
}

public sealed class FinYearPaperForm
{
    public int? PartnerId { get; set; }
    public string? Note { get; set; }
    public IFormFile? File { get; set; }
}
