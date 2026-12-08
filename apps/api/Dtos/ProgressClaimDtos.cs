namespace HrPayroll.Api.Dtos;

// ----- LPOs ---------------------------------------------------------------------------------------------------

/// <summary>Members are nullable so a missing field reaches the validator and gets a field message.</summary>
public sealed record ProgressItemTypeRequest(string? Code, int? Width, int? Height);

public sealed record ProgressLpoRequest(
    int? ProjectId, int? ClientId, string? LpoNumber, DateOnly? LpoDate, string? SectionTitle, string? Scope,
    decimal? LpoQty, decimal? Rate, string? Stage1Label, decimal? Stage1Percent, string? Stage2Label,
    int? DefaultWidth, int? DefaultHeight, string? Reviewer, bool? IsActive, List<ProgressItemTypeRequest?>? ItemTypes);

public sealed record ProgressItemTypeResponse(string Code, int Width, int Height);

/// <summary>
/// An LPO with how far its claims have got. <c>CertifiedQty1/2</c> add up the certified claims; <c>HasSubmittedClaims</c>
/// means the rate and stage split are fixed (they price the earlier claims).
/// </summary>
public sealed record ProgressLpoResponse(
    int Id, int ProjectId, string ProjectName, int ClientId, string ClientName, string LpoNumber, DateOnly? LpoDate,
    string SectionTitle, string Scope, decimal LpoQty, decimal Rate, string Stage1Label, decimal Stage1Percent, string Stage2Label,
    decimal Rate1, decimal Rate2, int DefaultWidth, int DefaultHeight, string Reviewer, bool IsActive,
    IReadOnlyList<ProgressItemTypeResponse> ItemTypes, int ClaimCount, decimal CertifiedQty1, decimal CertifiedQty2,
    decimal CertifiedAmount, bool HasSubmittedClaims, int? OpenClaimId);

/// <summary>A floor of the LPO's project whose WIR is approved (with or without comments) in the latest Site Progress report.</summary>
public sealed record ProgressFloorOption(string Floor, string WirStatus);

public sealed record ProgressFloorsResponse(string? ReportDate, IReadOnlyList<ProgressFloorOption> Approved, IReadOnlyList<string> NotApproved);

// ----- claims -------------------------------------------------------------------------------------------------

public sealed record ProgressClaimCreateRequest(int? LpoId);

public sealed record ProgressClaimLineRequest(string? Floor, string? ItemCode, int? AlignedQty, int? InstalledQty);

/// <summary><c>ClaimMonth</c> is yyyy-MM.</summary>
public sealed record ProgressClaimUpdateRequest(DateOnly? ClaimDate, string? ClaimMonth, List<ProgressClaimLineRequest?>? Lines);

public sealed record ProgressCertifyRequest(string? PcRef, DateOnly? CertifiedDate, decimal? CertifiedQty1, decimal? CertifiedQty2);

public sealed record ProgressClaimLineResponse(string Floor, string ItemCode, int AlignedQty, int InstalledQty, int Width, int Height, decimal UnitArea);

/// <summary>One stage row of the progress invoice. Quantities are m², amounts AED excluding VAT.</summary>
public sealed record ProgressStageFigures(
    string Label, decimal Weight, decimal Rate, decimal LpoQty, decimal LpoAmount, decimal PaidAmount, decimal PendingAmount,
    decimal OverallQty, decimal PreviousQty, decimal CurrentQty, decimal PendingQty, decimal CurrentAmount);

public sealed record ProgressClaimFigures(
    ProgressStageFigures Stage1, ProgressStageFigures Stage2, decimal TotalRate, decimal LpoAmount, decimal PaidAmount,
    decimal PendingAmount, decimal SubTotal, decimal Vat, decimal Total, int AlignedUnits, int InstalledUnits);

/// <summary>Who and what the progress invoice prints in its header and signature block.</summary>
public sealed record ProgressClaimParties(
    string CompanyName, string CompanyMobile, string CompanyEmail, string CompanyAddress, string CompanyTrn,
    string SignerName, string SignerTitle, string Reviewer, string ClientName, string ProjectName, string LpoNumber,
    string SectionTitle, string Scope);

public sealed record ProgressClaimSummary(
    int Id, int LpoId, string Number, string Status, DateOnly ClaimDate, string ClaimMonth, decimal CurrentQty1, decimal CurrentQty2,
    decimal SubTotal, decimal Total, string PcRef, decimal? CertifiedQty1, decimal? CertifiedQty2, decimal? CertifiedAmount,
    int? InvoiceId, string? InvoiceNumber, string? InvoiceStatus);

/// <summary>
/// A claim with its BOQ lines and its progress invoice figures: worked out live for a draft, as frozen at submission after.
/// </summary>
public sealed record ProgressClaimResponse(
    int Id, int LpoId, string Number, string Status, DateOnly ClaimDate, string ClaimMonth, IReadOnlyList<ProgressClaimLineResponse> Lines,
    ProgressClaimFigures Figures, ProgressClaimParties Parties, DateTime? SubmittedUtc, string? SubmittedBy,
    string PcRef, DateOnly? CertifiedDate, decimal? CertifiedQty1, decimal? CertifiedQty2, decimal? CertifiedAmount,
    int? InvoiceId, string? InvoiceNumber, string? InvoiceStatus, string CreatedBy, DateTime UpdatedUtc);
