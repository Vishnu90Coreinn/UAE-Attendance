namespace HrPayroll.Api.Dtos;

// ----- LPOs ---------------------------------------------------------------------------------------------------

/// <summary>Members are nullable so a missing field reaches the validator and gets a field message.</summary>
/// <summary>A shutter type and how many of it each floor has (<c>PerFloor</c>, 1 when left out).</summary>
public sealed record ProgressItemTypeRequest(string? Code, int? Width, int? Height, int? PerFloor = null);

public sealed record ProgressLpoRequest(
    int? ProjectId, int? ClientId, string? LpoNumber, DateOnly? LpoDate, string? SectionTitle, string? Scope,
    decimal? LpoQty, decimal? Rate, string? Stage1Label, decimal? Stage1Percent, string? Stage2Label,
    int? DefaultWidth, int? DefaultHeight, string? Reviewer, bool? IsActive, List<ProgressItemTypeRequest?>? ItemTypes,
    decimal? OpeningQty1 = null, decimal? OpeningQty2 = null, int? FirstNumber = null,
    List<ProgressFloorSetupDto?>? Floors = null,
    string? Unit = null, string? Stage3Label = null, string? Stage4Label = null,
    decimal? PartRate1 = null, decimal? PartRate2 = null, decimal? PartRate3 = null, decimal? PartRate4 = null);

/// <summary>
/// A floor whose whole alignment or installation was claimed before the app. <c>Shutters</c> is how many the floor has when it
/// differs from the LPO's usual floor; left out, the floor counts every type as many times as the LPO says.
/// </summary>
public sealed record ProgressFloorSetupDto(string? Floor, bool AlignedBefore, bool InstalledBefore, int? Shutters = null);

public sealed record ProgressItemTypeResponse(string Code, int Width, int Height, int PerFloor);

/// <summary>
/// An LPO with how far its claims have got. <c>CertifiedQty1/2</c> add up the certified claims; <c>HasSubmittedClaims</c>
/// means the rate and stage split are fixed (they price the earlier claims).
/// </summary>
public sealed record ProgressLpoResponse(
    int Id, int ProjectId, string ProjectName, int ClientId, string ClientName, string LpoNumber, DateOnly? LpoDate,
    string SectionTitle, string Scope, decimal LpoQty, decimal Rate, string Stage1Label, decimal Stage1Percent, string Stage2Label,
    decimal Rate1, decimal Rate2, int DefaultWidth, int DefaultHeight, string Reviewer, bool IsActive,
    IReadOnlyList<ProgressItemTypeResponse> ItemTypes, int ClaimCount, decimal CertifiedQty1, decimal CertifiedQty2,
    decimal CertifiedAmount, bool HasSubmittedClaims, int? OpenClaimId,
    decimal OpeningQty1, decimal OpeningQty2, int FirstNumber, IReadOnlyList<ProgressFloorSetupDto> Floors,
    string Unit, string Stage3Label, string Stage4Label, decimal Rate3, decimal Rate4);

/// <summary>A floor of the LPO's project whose WIR is approved (with or without comments) in the latest Site Progress report.</summary>
/// <summary>A WIR-approved floor, with the frames and shutters Site Progress counts on it: the most a claim can align and install there.</summary>
public sealed record ProgressFloorOption(string Floor, string WirStatus, int Frames, int Shutters);

/// <summary>An apartment of a floor in Site Progress: its glass and the running metres its balustrade is priced on.</summary>
/// <summary>Metres is what can be claimed now: the installed share of the apartment, less what earlier claims already billed.</summary>
public sealed record ProgressBalustradeApartment(string Apartment, int GlassTotal, int GlassInstalled, decimal Metres, decimal TotalMetres = 0m, decimal ClaimedMetres = 0m);

/// <summary>
/// A floor that has apartments in Site Progress. <c>Complete</c> means every apartment has all its glass installed, which is
/// when the floor can be claimed; <c>Claimed</c> means an earlier claim (or the paper claims before the app) already has it.
/// </summary>
/// <summary>Metres is what can be claimed now. A floor need not be complete: the installed part can be claimed and the rest later. Claimed means nothing is left to claim.</summary>
public sealed record ProgressBalustradeFloor(string Floor, bool Complete, bool Claimed, decimal Metres, IReadOnlyList<ProgressBalustradeApartment> Apartments, decimal TotalMetres = 0m, decimal ClaimedMetres = 0m);

public sealed record ProgressFloorsResponse(string? ReportDate, IReadOnlyList<ProgressFloorOption> Approved, IReadOnlyList<string> NotApproved,
    IReadOnlyList<ProgressBalustradeFloor>? Balustrade = null);

// ----- claims -------------------------------------------------------------------------------------------------

public sealed record ProgressClaimCreateRequest(int? LpoId);

/// <summary>Shutter LPOs send the item and its counts; a running-metre LPO sends just the floor it claims.</summary>
public sealed record ProgressClaimLineRequest(string? Floor, string? ItemCode = null, int? AlignedQty = null, int? InstalledQty = null);

/// <summary><c>ClaimMonth</c> is yyyy-MM.</summary>
public sealed record ProgressClaimUpdateRequest(DateOnly? ClaimDate, string? ClaimMonth, List<ProgressClaimLineRequest?>? Lines);

/// <summary>An existing tax invoice to tie a certified claim to.</summary>
public sealed record ProgressLinkInvoiceRequest(int? InvoiceId);

public sealed record ProgressCertifyRequest(string? PcRef, DateOnly? CertifiedDate, decimal? CertifiedQty1, decimal? CertifiedQty2 = null);

public sealed record ProgressClaimLineResponse(string Floor, string ItemCode, int AlignedQty, int InstalledQty, int Width, int Height, decimal UnitArea,
    decimal Metres);

/// <summary>
/// What was claimed on a floor before this claim: shutters of one type (on the earlier claims, or before the app), or on a
/// running-metre LPO the metres of the floor (no item).
/// </summary>
public sealed record ProgressEarlierCount(string Floor, string ItemCode, int Aligned, int Installed, decimal Metres = 0);

/// <summary>One stage or part row of the progress invoice. Quantities are in the LPO's unit, amounts AED excluding VAT.</summary>
public sealed record ProgressStageFigures(
    string Label, decimal Weight, decimal Rate, decimal LpoQty, decimal LpoAmount, decimal PaidAmount, decimal PendingAmount,
    decimal OverallQty, decimal PreviousQty, decimal CurrentQty, decimal PendingQty, decimal CurrentAmount);

public sealed record ProgressClaimFigures(
    ProgressStageFigures Stage1, ProgressStageFigures Stage2, decimal TotalRate, decimal LpoAmount, decimal PaidAmount,
    decimal PendingAmount, decimal SubTotal, decimal Vat, decimal Total, int AlignedUnits, int InstalledUnits,
    ProgressStageFigures? Stage3 = null, string Unit = "SQM", ProgressStageFigures? Stage4 = null)
{
    /// <summary>The rows the invoice prints: two, or up to four on a running-metre LPO.</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public IReadOnlyList<ProgressStageFigures> Stages => new[] { Stage1, Stage2, Stage3, Stage4 }.OfType<ProgressStageFigures>().ToList();
}

/// <summary>Who and what the progress invoice prints in its header and signature block.</summary>
public sealed record ProgressClaimParties(
    string CompanyName, string CompanyMobile, string CompanyEmail, string CompanyAddress, string CompanyTrn,
    string SignerName, string SignerTitle, string Reviewer, string ClientName, string ProjectName, string LpoNumber,
    string SectionTitle, string Scope, string CompanySubtitle = "", string ClientTrn = "", string ClientAddress = "", DateOnly? LpoDate = null)
{
    /// <summary>Snapshots taken before these fields existed read them as empty; fills them in from the current settings.</summary>
    public ProgressClaimParties WithMissing(ProgressClaimParties now) => this with
    {
        CompanySubtitle = CompanySubtitle.Length > 0 ? CompanySubtitle : now.CompanySubtitle,
        ClientTrn = ClientTrn.Length > 0 ? ClientTrn : now.ClientTrn,
        ClientAddress = ClientAddress.Length > 0 ? ClientAddress : now.ClientAddress,
        LpoDate = LpoDate ?? now.LpoDate,
    };
}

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
    int? InvoiceId, string? InvoiceNumber, string? InvoiceStatus, string CreatedBy, DateTime UpdatedUtc,
    IReadOnlyList<ProgressEarlierCount> Earlier, string? ReservedInvoiceNumber = null);
