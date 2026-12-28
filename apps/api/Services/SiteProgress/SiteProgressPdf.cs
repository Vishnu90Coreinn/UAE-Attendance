using System.Globalization;
using HrPayroll.Api.Dtos;
using Microsoft.Extensions.Configuration;
using UglyToad.PdfPig.Content;
using UglyToad.PdfPig.Writer;

namespace HrPayroll.Api.Services;

/// <summary>
/// The site progress reports as A4 PDFs: the current status (summary figures, floors table with totals, signature blocks)
/// and a month (totals, a chart of what was installed each day, then each saved day with the floors that changed).
/// </summary>
public sealed class SiteProgressPdf(IConfiguration configuration, CompanyLogo companyLogo)
{
    private const double Left = PdfLetterhead.Left;
    private const double Right = PdfLetterhead.Right;
    private static readonly double[] Widths = [100, 38, 34, 44, 72, 60, 70, 105];

    public byte[] Generate(SiteProgressResponse report, PayrollCompany company)
    {
        PdfText.EnsurePrintable(report.ProjectName);
        PdfText.EnsurePrintable(report.UpdatedBy ?? "");
        foreach (var f in report.Floors) { PdfText.EnsurePrintable(f.Floor); PdfText.EnsurePrintable(f.Remarks); }
        try
        {
            using var document = new PdfDocumentBuilder();
            var regular = document.AddTrueTypeFont(PdfText.Font("Regular"));
            var bold = document.AddTrueTypeFont(PdfText.Font("Bold"));
            PdfText.WithArabic(document, regular, bold);
            var logo = CompanyLogo.ForPdf(companyLogo);
            var images = new Dictionary<byte[], PdfPageBuilder.AddedImage>();
            var details = PdfText.Letterhead(configuration, company.ContactEmail);
            var date = DateOnly.ParseExact(report.Date, "yyyy-MM-dd", CultureInfo.InvariantCulture).ToString("dd MMMM yyyy", CultureInfo.InvariantCulture);

            var pages = new List<PdfCanvas>();
            PdfCanvas NewPage(bool first, out double y)
            {
                var cv = new PdfCanvas(document.AddPage(PageSize.A4), regular, bold, images);
                pages.Add(cv);
                var rule = PdfLetterhead.Draw(cv, logo, company, details, "SITE PROGRESS REPORT", date, null);
                y = rule - 20;
                if (first)
                {
                    cv.Text("PROJECT", Left, y, 6.8, true, PdfStyle.Muted);
                    cv.Text(cv.Fit(report.ProjectName, Right - Left, 12, true), Left, y - 14, 12, true);
                    y -= 34;
                    Kpis(cv, report.Kpis, ref y);
                }
                return cv;
            }

            var canvas = NewPage(true, out var y);
            Header(canvas, ref y);
            foreach (var f in report.Floors)
            {
                var floor = canvas.Wrap(f.Floor, Widths[0] - 12, 8.5, true);
                var remarks = canvas.Wrap(f.Remarks.Length == 0 ? "-" : f.Remarks, Widths[7] - 12, 8.5);
                var wir = canvas.Wrap(SiteProgressService.WirLabel(f.WirStatus), Widths[6] - 12, 8.5);
                var align = canvas.Wrap(ShortAlignment(f.Alignment), Widths[4] - 12, 8.5);
                var height = new[] { floor.Count, remarks.Count, wir.Count, align.Count }.Max() * 11 + 8;
                if (y - height < 60)
                {
                    canvas = NewPage(false, out y);
                    Header(canvas, ref y);
                }
                var x = Left;
                string[] numbers = [f.Frames.ToString(CultureInfo.InvariantCulture), f.Glass.ToString(CultureInfo.InvariantCulture), f.Shutters.ToString(CultureInfo.InvariantCulture)];
                for (var l = 0; l < floor.Count; l++) canvas.Text(floor[l], x + 6, y - 14 - l * 11, 8.5, true);
                x += Widths[0];
                for (var n = 0; n < 3; n++)
                {
                    canvas.RightText(numbers[n], x + Widths[n + 1] - 6, y - 14, 8.5);
                    x += Widths[n + 1];
                }
                for (var l = 0; l < align.Count; l++) canvas.Text(align[l], x + 6, y - 14 - l * 11, 8.5);
                x += Widths[4];
                canvas.Text(canvas.Fit(SiteProgressService.CompletionLabel(f.Completion), Widths[5] - 12, 8.5), x + 6, y - 14, 8.5);
                x += Widths[5];
                for (var l = 0; l < wir.Count; l++) canvas.Text(wir[l], x + 6, y - 14 - l * 11, 8.5);
                x += Widths[6];
                for (var l = 0; l < remarks.Count; l++) canvas.Text(remarks[l], x + 6, y - 14 - l * 11, 8.5, false, PdfStyle.Muted);
                y -= height;
                canvas.Rule(Left, Right, y, 0.4, PdfStyle.Hairline);
            }

            if (y - 24 < 60) { canvas = NewPage(false, out y); Header(canvas, ref y); }
            var k = report.Kpis;
            canvas.Fill(Left, y - 22, Right - Left, 22, PdfStyle.Panel);
            canvas.Text("Total", Left + 6, y - 14, 8.5, true);
            var at = Left + Widths[0];
            int[] sums = [k.TotalFrames, k.TotalGlass, k.TotalShutters];
            for (var n = 0; n < 3; n++)
            {
                canvas.RightText(sums[n].ToString("N0", CultureInfo.InvariantCulture), at + Widths[n + 1] - 6, y - 14, 8.5, true);
                at += Widths[n + 1];
            }
            canvas.Text($"{k.AlignmentComplete} aligned", at + 6, y - 14, 8.5, true);
            canvas.Text($"{k.CompletedFloors} done", at + Widths[4] + 6, y - 14, 8.5, true);
            canvas.Text($"{k.ApprovedWir} approved", at + Widths[4] + Widths[5] + 6, y - 14, 8.5, true);
            y -= 22;

            if (y < 150) { canvas = NewPage(false, out y); }
            y -= 44;
            var blocks = new[] { "Site Engineer / Subcontractor", "QA/QC Inspector", "Consultant Approval" };
            const double blockWidth = 150;
            for (var i = 0; i < blocks.Length; i++)
            {
                var x1 = Left + i * ((Right - Left - blockWidth) / 2);
                canvas.Rule(x1, x1 + blockWidth, y, 0.6, PdfStyle.Ink);
                canvas.Text(blocks[i], x1, y - 11, 7.8, true);
                canvas.Text("Signature & Date", x1, y - 22, 7.2, false, PdfStyle.Muted);
            }
            var saved = report.UpdatedUtc is { } utc
                ? $"Last saved by {report.UpdatedBy} on {PdfText.CompanyTime(utc).ToString("dd MMM yyyy, HH:mm", CultureInfo.InvariantCulture)}"
                : "";
            Footers(pages, saved);
            return document.Build();
        }
        catch (InvalidOperationException ex) when (ex.Message.StartsWith("The font does not contain a character:", StringComparison.Ordinal))
        {
            throw new PdfTextNotSupportedException(ex);
        }
    }

    private static void Kpis(PdfCanvas cv, SiteProgressKpis k, ref double y)
    {
        string N(int v) => v.ToString("N0", CultureInfo.InvariantCulture);
        (string, string)[][] rows =
        [
            [("ALUMINIUM FRAMES", N(k.TotalFrames)), ("FIXED GLASS", N(k.TotalGlass)), ("SHUTTERS FINISHED", N(k.TotalShutters)),
             ("COMPLETED FLOORS", N(k.CompletedFloors)), ("PENDING INSTALL.", N(k.NoProgressFloors)), ("HANDOVER READY", k.HandoverReadyPercent + "%")],
            [("NOT ALIGNED", N(k.AlignmentNotComplete)), ("ALIGNING", N(k.AlignmentUnderProcess)), ("ALIGNED", N(k.AlignmentComplete)),
             ("WIR APPROVED", N(k.ApprovedWir)), ("WIR PENDING", N(k.PendingWir)), ("WIR REJECTED", N(k.RejectedWir))],
        ];
        const double gap = 6;
        var width = (Right - Left - gap * 5) / 6;
        foreach (var items in rows)
        {
            for (var i = 0; i < items.Length; i++)
            {
                var x = Left + i * (width + gap);
                cv.Fill(x, y - 40, width, 40, PdfStyle.Panel);
                cv.Text(cv.Fit(items[i].Item1, width - 12, 6.0, true), x + 6, y - 13, 6.0, true, PdfStyle.Muted);
                cv.Text(items[i].Item2, x + 6, y - 32, 14, true, PdfStyle.Teal);
            }
            y -= 40 + 6;
        }
        y -= 12;
    }

    public byte[] GenerateMonth(SiteProgressHistoryResponse history, string projectName, PayrollCompany company)
    {
        PdfText.EnsurePrintable(projectName);
        foreach (var d in history.Days)
        {
            PdfText.EnsurePrintable(d.UpdatedBy);
            foreach (var f in d.Floors) PdfText.EnsurePrintable(f.Floor);
        }
        try
        {
            using var document = new PdfDocumentBuilder();
            var regular = document.AddTrueTypeFont(PdfText.Font("Regular"));
            var bold = document.AddTrueTypeFont(PdfText.Font("Bold"));
            PdfText.WithArabic(document, regular, bold);
            var logo = CompanyLogo.ForPdf(companyLogo);
            var images = new Dictionary<byte[], PdfPageBuilder.AddedImage>();
            var details = PdfText.Letterhead(configuration, company.ContactEmail);
            var first = DateOnly.ParseExact(history.Month, "yyyy-MM", CultureInfo.InvariantCulture);
            var month = first.ToString("MMMM yyyy", CultureInfo.InvariantCulture);
            var pages = new List<PdfCanvas>();

            PdfCanvas NewPage(out double y)
            {
                var cv = new PdfCanvas(document.AddPage(PageSize.A4), regular, bold, images);
                pages.Add(cv);
                y = PdfLetterhead.Draw(cv, logo, company, details, "MONTHLY PROGRESS", month, null) - 20;
                return cv;
            }

            var canvas = NewPage(out var y);
            canvas.Text("PROJECT", Left, y, 6.8, true, PdfStyle.Muted);
            canvas.Text(canvas.Fit(projectName, Right - Left, 12, true), Left, y - 14, 12, true);
            y -= 34;

            // Totals: what was added in the month, over where the project stood after its last saved report.
            var t = history.Totals;
            var end = history.Days[0].Kpis;
            (string Label, int Value, string Standing)[] totals =
            [
                ("FRAMES", t.Frames, $"{end.TotalFrames} installed"), ("FIXED GLASS", t.Glass, $"{end.TotalGlass} installed"),
                ("SHUTTERS", t.Shutters, $"{end.TotalShutters} installed"), ("FLOORS DONE", t.CompletedFloors, $"{end.CompletedFloors} done"),
                ("WIR APPROVED", t.ApprovedWir, $"{end.ApprovedWir} approved"),
            ];
            const double gap = 6;
            var boxWidth = (Right - Left - gap * 4) / 5;
            for (var i = 0; i < totals.Length; i++)
            {
                var x = Left + i * (boxWidth + gap);
                canvas.Fill(x, y - 52, boxWidth, 52, PdfStyle.Panel);
                canvas.Text(totals[i].Label, x + 7, y - 13, 6.2, true, PdfStyle.Muted);
                canvas.Text(Signed(totals[i].Value), x + 7, y - 32, 15, true, totals[i].Value < 0 ? Red : PdfStyle.Teal);
                canvas.Text(totals[i].Standing, x + 7, y - 45, 7, false, PdfStyle.Muted);
            }
            y -= 52 + 24;

            Chart(canvas, ref y, first, history.Days, "Frames added each day", c => c.Frames);
            Chart(canvas, ref y, first, history.Days, "Fixed glass added each day", c => c.Glass);
            Chart(canvas, ref y, first, history.Days, "Shutters added each day", c => c.Shutters);
            y -= 4;

            MonthHeader(canvas, ref y);
            foreach (var d in history.Days.Reverse())
            {
                var note = d.IsOpening
                    ? $"First report, the starting figures: {d.Kpis.TotalFrames} frames, {d.Kpis.TotalGlass} glass, {d.Kpis.TotalShutters} shutters"
                    : d.Floors.Count == 0 ? "Saved with no change" : null;
                // Keep a day's heading with at least its first line.
                if (y - 38 < 60) { canvas = NewPage(out y); MonthHeader(canvas, ref y); }
                var date = DateOnly.ParseExact(d.Date, "yyyy-MM-dd", CultureInfo.InvariantCulture).ToString("ddd d MMM", CultureInfo.InvariantCulture);
                canvas.Fill(Left, y - 20, Right - Left, 20, PdfStyle.Stripe);
                canvas.Text(date, Left + 6, y - 13, 8.5, true);
                canvas.Text(canvas.Fit("by " + d.UpdatedBy, 110, 7.5), Left + 74, y - 13, 7.5, false, PdfStyle.Muted);
                if (!d.IsOpening) MonthFigures(canvas, y - 13, true, d.Change.Frames, d.Change.Glass, d.Change.Shutters, d.Change.CompletedFloors, d.Change.ApprovedWir);
                y -= 20;
                if (note is not null)
                {
                    canvas.Text(note, Left + 16, y - 12, 7.8, false, PdfStyle.Muted);
                    y -= 17;
                }
                foreach (var f in d.Floors)
                {
                    var name = canvas.Wrap(f.Floor + (f.Added ? " (added)" : f.Removed ? " (removed)" : ""), 170, 8);
                    var status = new[]
                    {
                        f.Removed || f.Alignment is null || (f.Added && f.Alignment == "NotComplete") ? null : SiteProgressService.AlignmentLabel(f.Alignment),
                        f.Removed || f.Completion is null || (f.Added && f.Completion == "NotStarted") ? null : SiteProgressService.CompletionLabel(f.Completion),
                        f.Removed || f.WirStatus is null || (f.Added && f.WirStatus == "Pending") ? null : "WIR " + SiteProgressService.WirLabel(f.WirStatus).Replace("WIR: ", ""),
                        f.RemarksChanged ? "Site note updated" : null,
                    }.Where(v => v is not null).ToList();
                    var notes = status.Count == 0 ? [] : canvas.Wrap(string.Join(", ", status), Right - Left - 22, 7.2);
                    var height = name.Count * 10.5 + notes.Count * 9.5 + 7;
                    if (y - height < 60)
                    {
                        canvas = NewPage(out y);
                        MonthHeader(canvas, ref y);
                        canvas.Text(date + " (continued)", Left + 6, y - 13, 8.5, true);
                        y -= 20;
                    }
                    for (var l = 0; l < name.Count; l++) canvas.Text(name[l], Left + 16, y - 11 - l * 10.5, 8);
                    MonthFigures(canvas, y - 11, false, f.Frames, f.Glass, f.Shutters, null, null);
                    for (var l = 0; l < notes.Count; l++) canvas.Text(notes[l], Left + 16, y - 11 - name.Count * 10.5 - l * 9.5, 7.2, false, PdfStyle.Muted);
                    y -= height;
                }
                canvas.Rule(Left, Right, y, 0.4, PdfStyle.Hairline);
            }
            Footers(pages, "Each day is compared with the report saved before it. A minus figure is a correction.");
            return document.Build();
        }
        catch (InvalidOperationException ex) when (ex.Message.StartsWith("The font does not contain a character:", StringComparison.Ordinal))
        {
            throw new PdfTextNotSupportedException(ex);
        }
    }

    private static readonly PdfStyle.Rgb Red = new(185, 28, 28);
    private static readonly string[] MonthColumns = ["Frames", "Glass", "Shutters", "Floors done", "WIR approved"];
    private const double MonthColumn = 66;

    private static string Signed(int n) => n > 0 ? "+" + n.ToString("N0", CultureInfo.InvariantCulture) : n.ToString("N0", CultureInfo.InvariantCulture);

    private static string ShortAlignment(string value) => SiteProgressService.AlignmentLabel(value).Replace("Alignment ", "");

    /// <summary>One column per calendar day, Sundays shaded; corrections hang below the line in red.</summary>
    private static void Chart(PdfCanvas cv, ref double y, DateOnly first, IReadOnlyList<SiteProgressDay> days, string title, Func<SiteProgressDelta, int> pick)
    {
        const double plot = 34;
        cv.Text(title, Left, y, 8, true);
        y -= 6;
        var count = DateTime.DaysInMonth(first.Year, first.Month);
        var column = (Right - Left) / count;
        var values = days.ToDictionary(d => int.Parse(d.Date[8..], CultureInfo.InvariantCulture), d => pick(d.Change));
        var up = Math.Max(0, values.Values.DefaultIfEmpty(0).Max());
        var down = Math.Max(0, -values.Values.DefaultIfEmpty(0).Min());
        var scale = (plot - 9) / Math.Max(up + down, 1);
        var below = down * scale + (down > 0 ? 9 : 0);
        var line = y - plot + below;
        for (var day = 1; day <= count; day++)
        {
            var x = Left + (day - 1) * column;
            if (first.AddDays(day - 1).DayOfWeek == DayOfWeek.Sunday) cv.Fill(x, y - plot, column, plot, PdfStyle.AmberTint);
            if (values.TryGetValue(day, out var v) && v != 0)
            {
                var size = Math.Max(1.5, Math.Abs(v) * scale);
                cv.Fill(x + 2, v > 0 ? line : line - size, column - 4, size, v > 0 ? PdfStyle.Teal : Red);
                var label = v.ToString(CultureInfo.InvariantCulture);
                cv.Text(label, x + (column - cv.Width(label, 6.2, true)) / 2, v > 0 ? line + size + 2 : line - size - 7, 6.2, true);
            }
            var number = day.ToString(CultureInfo.InvariantCulture);
            cv.Text(number, x + (column - cv.Width(number, 5.6)) / 2, y - plot - 8, 5.6, false, PdfStyle.Muted);
        }
        cv.Rule(Left, Right, line, 0.6, PdfStyle.Hairline);
        y -= plot + 26;
    }

    private static void MonthHeader(PdfCanvas cv, ref double y)
    {
        cv.Fill(Left, y - 22, Right - Left, 22, PdfStyle.Panel);
        cv.Text("Date / floor", Left + 6, y - 14, 8, true);
        for (var i = 0; i < MonthColumns.Length; i++)
            cv.RightText(MonthColumns[i], Right - 6 - (MonthColumns.Length - 1 - i) * MonthColumn, y - 14, 8, true);
        y -= 22;
        cv.Rule(Left, Right, y, 1.2, PdfStyle.Teal);
    }

    private static void MonthFigures(PdfCanvas cv, double baseline, bool strong, params int?[] values)
    {
        for (var i = 0; i < values.Length; i++)
        {
            if (values[i] is not { } v) continue;
            var color = v < 0 ? Red : v == 0 ? PdfStyle.Muted : PdfStyle.Ink;
            cv.RightText(v == 0 ? "-" : Signed(v), Right - 6 - (MonthColumns.Length - 1 - i) * MonthColumn, baseline, 8.5, strong && v != 0, color);
        }
    }

    private static void Footers(List<PdfCanvas> pages, string note)
    {
        for (var i = 0; i < pages.Count; i++)
        {
            pages[i].Rule(Left, Right, 46, 0.4, PdfStyle.Hairline);
            pages[i].Text(note, Left, 34, 7, false, PdfStyle.Muted);
            pages[i].RightText($"Page {i + 1} of {pages.Count}", Right, 34, 7, false, PdfStyle.Muted);
        }
    }

    private static void Header(PdfCanvas cv, ref double y)
    {
        string[] headings = ["Floor", "Frames", "Glass", "Shutters", "Alignment", "Completion", "WIR Status", "Site Remarks"];
        cv.Fill(Left, y - 22, Right - Left, 22, PdfStyle.Panel);
        var x = Left;
        for (var c = 0; c < headings.Length; c++)
        {
            if (c is 1 or 2 or 3) cv.RightText(headings[c], x + Widths[c] - 6, y - 14, 8, true);
            else cv.Text(headings[c], x + 6, y - 14, 8, true);
            x += Widths[c];
        }
        y -= 22;
        cv.Rule(Left, Right, y, 1.2, PdfStyle.Teal);
    }
}
