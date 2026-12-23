namespace HrPayroll.Api.Dtos;

public sealed record SiteProjectResponse(int Id, string Name, bool IsActive, bool IsBalustrade);

/// <summary>Members are nullable so a missing field reaches the validator and gets a field message.</summary>
/// <summary>Left out, <c>IsBalustrade</c> is false on a new project and unchanged on an existing one.</summary>
public sealed record SiteProjectRequest(string? Name, bool? IsActive = null, bool? IsBalustrade = null);

/// <summary>One floor of a report. Counts are nullable so a missing value is reported as a field error.</summary>
public sealed record SiteProgressFloorRequest(string? Floor, int? Frames, int? Glass, int? Shutters, string? Alignment, string? Completion, string? WirStatus, string? Remarks, bool? IsLocked = null);

/// <summary>An apartment of a floor: its glass Nos and the running metres its balustrade is priced on (up to 3 decimals).</summary>
public sealed record SiteProgressApartmentRequest(string? Floor, string? Apartment, int? GlassTotal, int? GlassInstalled, decimal? Metres);

/// <summary>When <c>Apartments</c> is left out the report keeps the apartments it already has.</summary>
public sealed record SiteProgressSaveRequest(List<SiteProgressFloorRequest?>? Floors, List<SiteProgressApartmentRequest?>? Apartments = null);

public sealed record SiteProgressApartmentResponse(string Floor, string Apartment, int GlassTotal, int GlassInstalled, decimal Metres);

public sealed record SiteProgressFloorResponse(string Floor, int Frames, int Glass, int Shutters, string Alignment, string Completion, string WirStatus, string Remarks, bool IsLocked = false);

/// <summary>
/// The summary figures, always computed on the server. <c>HandoverReadyPercent</c> is the share of floors that are
/// completed and whose WIR the consultant has approved (with or without comments), rounded to a whole percent.
/// </summary>
public sealed record SiteProgressKpis(
    int TotalFrames, int TotalGlass, int TotalShutters, int CompletedFloors, int NoProgressFloors,
    int PendingWir, int ApprovedWir, int RejectedWir,
    int AlignmentNotComplete, int AlignmentUnderProcess, int AlignmentComplete, int HandoverReadyPercent);

/// <summary>
/// One floor that changed on a day. Counts are the difference from the previous saved report (negative for a correction);
/// a status is filled in only when it changed, with its new value.
/// </summary>
public sealed record SiteProgressFloorChange(
    string Floor, int Frames, int Glass, int Shutters, string? Alignment, string? Completion, string? WirStatus,
    bool Added, bool Removed, bool RemarksChanged);

/// <summary>Work recorded between two saved reports, or the sum of it over a month.</summary>
public sealed record SiteProgressDelta(int Frames, int Glass, int Shutters, int CompletedFloors, int ApprovedWir);

/// <summary>
/// One saved day. <c>IsOpening</c> marks the project's first report: its figures are where tracking started, not work done
/// that day, so its <c>Change</c> is zero and it is left out of the month's totals.
/// </summary>
public sealed record SiteProgressDay(
    string Date, string UpdatedBy, bool IsOpening, SiteProgressDelta Change, SiteProgressKpis Kpis,
    IReadOnlyList<SiteProgressFloorChange> Floors, int ApartmentGlass = 0);

/// <summary>A month of a project's saved reports, newest day first.</summary>
public sealed record SiteProgressHistoryResponse(int ProjectId, string Month, SiteProgressDelta Totals, IReadOnlyList<SiteProgressDay> Days);

/// <summary>
/// A report for one project and date. When none is saved yet, <c>Exists</c> is false and <c>Floors</c> is the most recent
/// earlier report's floors (<c>CopiedFromDate</c>) as a starting point; nothing is stored until the report is saved.
/// </summary>
public sealed record SiteProgressResponse(
    int ProjectId, string ProjectName, string Date, bool Exists, string? CopiedFromDate,
    string? UpdatedBy, DateTime? UpdatedUtc, IReadOnlyList<SiteProgressFloorResponse> Floors, SiteProgressKpis Kpis,
    IReadOnlyList<SiteProgressApartmentResponse>? Apartments = null);
