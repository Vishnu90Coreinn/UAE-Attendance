namespace HrPayroll.Api.Data.Entities;

// Progress claims: the monthly claim on a contract (LPO) priced per square metre, its BOQ annex of shutters marked by floor and
// item, the client's Progress Payment Certificate, and the tax invoice raised for the certified amount.
// Design: the "Progress Invoice & BOQ" design note.

/// <summary>How an LPO is measured, which also decides how its claims are marked and priced.</summary>
public static class ProgressUnits
{
    /// <summary>Shutters by size, priced per m² in two stages split by percent.</summary>
    public const string SquareMetre = "SQM";
    /// <summary>
    /// Running metres (balustrade): the metres of each apartment come from Site Progress, a floor is claimed once all its
    /// apartments are complete, and every part (two to four, each with its own rate) is claimed together.
    /// </summary>
    public const string LinearMetre = "LM";
    public static readonly string[] All = [SquareMetre, LinearMetre];
}

/// <summary>
/// A client's purchase order (LPO) for installation work. Per m² it is paid in two stages: alignment of the outer frames
/// (<see cref="Stage1Percent"/>, 15% on One By Binghatti) and installation of the shutters with glass (the rest). Per running
/// metre it is paid in up to four parts at the amounts the LPO gives each (<see cref="PartRate1"/> and the others), always together.
/// </summary>
public sealed class ProgressLpo
{
    public int Id { get; set; }

    /// <summary>The Site Progress project whose floors and WIR statuses the claims are checked against.</summary>
    public int ProjectId { get; set; }
    public SiteProject Project { get; set; } = null!;

    /// <summary>The client the tax invoices are addressed to.</summary>
    public int ClientId { get; set; }
    public InvoiceClient Client { get; set; } = null!;

    public string LpoNumber { get; set; } = "";
    public DateOnly? LpoDate { get; set; }

    /// <summary>The heading of the claim table, "SLIDING DOOR SHUTTER".</summary>
    public string SectionTitle { get; set; } = "";

    /// <summary>The work, as written on the tax invoice: "Installation of Sliding Door Shutter".</summary>
    public string Scope { get; set; } = "";

    /// <summary>One of <see cref="ProgressUnits"/>.</summary>
    public string Unit { get; set; } = ProgressUnits.SquareMetre;

    /// <summary>Contract quantity in the LPO's unit.</summary>
    public decimal LpoQty { get; set; }

    /// <summary>Rate per unit (AED), excluding VAT; for running metres, the parts added up.</summary>
    public decimal Rate { get; set; }

    public string Stage1Label { get; set; } = "";
    public decimal Stage1Percent { get; set; }
    public string Stage2Label { get; set; } = "";

    /// <summary>The third and fourth parts of a running-metre LPO; empty when it has fewer.</summary>
    public string Stage3Label { get; set; } = "";
    public string Stage4Label { get; set; } = "";

    /// <summary>AED per running metre of each part; zero on an m² LPO, whose rates come from the percent split.</summary>
    public decimal PartRate1 { get; set; }
    public decimal PartRate2 { get; set; }
    public decimal PartRate3 { get; set; }
    public decimal PartRate4 { get; set; }

    /// <summary>The size new item types start with (mm).</summary>
    public int DefaultWidth { get; set; }
    public int DefaultHeight { get; set; }

    /// <summary>Who reviews the progress invoice on the client's side, printed in the "Reviewed / Approved By" box.</summary>
    public string Reviewer { get; set; } = "";

    /// <summary>
    /// m² of each stage certified before claims were made in the app (the claims done on paper). They count as "previous" on the
    /// first claim here, so the pending quantities and the amount paid are right from the start.
    /// </summary>
    public decimal OpeningQty1 { get; set; }
    public decimal OpeningQty2 { get; set; }

    /// <summary>The number the first claim in the app takes, so it carries on from the paper claims (PI-00003 after two).</summary>
    public int FirstSequence { get; set; } = 1;

    /// <summary>Floors as JSON: the floors whose alignment or installation was claimed before the app.</summary>
    public string FloorsJson { get; set; } = "[]";

    public bool IsActive { get; set; } = true;
    public string CreatedBy { get; set; } = "";
    public DateTime CreatedUtc { get; set; }
    public DateTime UpdatedUtc { get; set; }

    public List<ProgressItemType> ItemTypes { get; set; } = [];
    public List<ProgressClaim> Claims { get; set; } = [];
}

/// <summary>A shutter type of an LPO (CW01, CW26…), its size and how many each floor has. The area of one unit is width × height.</summary>
public sealed class ProgressItemType
{
    public int Id { get; set; }
    public int LpoId { get; set; }
    public ProgressLpo Lpo { get; set; } = null!;
    public int SortOrder { get; set; }
    public string Code { get; set; } = "";
    public int Width { get; set; }
    public int Height { get; set; }
    /// <summary>How many of this type each floor has; usually 1.</summary>
    public int PerFloor { get; set; } = 1;
}

public static class ProgressClaimStatuses
{
    /// <summary>Being marked; nothing is fixed yet.</summary>
    public const string Draft = "Draft";
    /// <summary>Sent to the client: the figures, company details and signatory are frozen in <see cref="ProgressClaim.SnapshotJson"/>.</summary>
    public const string Submitted = "Submitted";
    /// <summary>The client's certificate is recorded. Its quantities are what the next claim counts as "previous".</summary>
    public const string Certified = "Certified";
    public static readonly string[] All = [Draft, Submitted, Certified];
}

/// <summary>
/// One monthly claim (progress invoice PI-00002) on an LPO. Only one claim of an LPO is open (draft or submitted) at a time,
/// so "previous" is always the sum of the certified claims before it.
/// </summary>
public sealed class ProgressClaim
{
    public int Id { get; set; }
    public int LpoId { get; set; }
    public ProgressLpo Lpo { get; set; } = null!;

    /// <summary>1, 2, 3… within the LPO; printed as PI-00001.</summary>
    public int Sequence { get; set; }
    public string Status { get; set; } = ProgressClaimStatuses.Draft;
    public DateOnly ClaimDate { get; set; }

    /// <summary>The first day of the month the work was done in.</summary>
    public DateOnly ClaimMonth { get; set; }

    /// <summary>The figures, company details and signatory at the moment of submission; null while a draft.</summary>
    public string? SnapshotJson { get; set; }
    public DateTime? SubmittedUtc { get; set; }
    public string? SubmittedBy { get; set; }

    /// <summary>The client's Progress Payment Certificate reference, "AII-PO-000019513-P1".</summary>
    public string PcRef { get; set; } = "";
    public DateOnly? CertifiedDate { get; set; }

    /// <summary>The quantity the client certified for each stage or part; at most what was claimed.</summary>
    public decimal? CertifiedQty1 { get; set; }
    public decimal? CertifiedQty2 { get; set; }
    public DateTime? CertifiedUtc { get; set; }
    public string? CertifiedBy { get; set; }

    /// <summary>The tax invoice raised for the certified amount.</summary>
    public int? InvoiceId { get; set; }
    public Invoice? Invoice { get; set; }

    /// <summary>
    /// The tax invoice number kept for this claim when it was first submitted. The progress invoice prints it, and the tax invoice
    /// raised after the certificate is issued under the same number.
    /// </summary>
    public string? ReservedInvoiceNumber { get; set; }

    public string CreatedBy { get; set; } = "";
    public DateTime CreatedUtc { get; set; }
    public DateTime UpdatedUtc { get; set; }

    public List<ProgressClaimLine> Lines { get; set; } = [];
}

/// <summary>
/// One row of a claim's BOQ. For shutters, a floor × item: how many units had their frames aligned and how many had shutters
/// and glass installed this month, with the item's size copied in so a later size change never alters a claim. For running
/// metres, an apartment of a claimed floor (its number in <c>ItemCode</c>): its metres, copied from Site Progress when the claim
/// was saved, which every part of the LPO is claimed on.
/// </summary>
public sealed class ProgressClaimLine
{
    public int Id { get; set; }
    public int ClaimId { get; set; }
    public ProgressClaim Claim { get; set; } = null!;
    public int SortOrder { get; set; }
    public string Floor { get; set; } = "";
    public string ItemCode { get; set; } = "";
    public int AlignedQty { get; set; }
    public int InstalledQty { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }
    public decimal Metres { get; set; }
}
