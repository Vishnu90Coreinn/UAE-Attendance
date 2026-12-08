using System.Globalization;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using UglyToad.PdfPig.Content;
using UglyToad.PdfPig.Writer;

namespace HrPayroll.Api.Services;

/// <summary>
/// What a claim prints, as one PDF: the progress invoice (A4 landscape, laid out like the client's Excel cover page), the payment
/// application (A4 portrait, the to-date / previous / this-claim amounts) and the BOQ annex (A4 portrait, the shutters counted in
/// the claim). All print from the same figures, so their totals agree.
/// </summary>
public sealed class ProgressClaimPdf
{
    private const double Left = 36;

    /// <summary>
    /// The progress invoice the client receives as one document: the invoice on a landscape page, then the payment application
    /// and the BOQ annex on portrait pages, so neither goes out apart from the invoice it supports.
    /// </summary>
    public byte[] Invoice(ProgressClaimResponse claim, byte[]? logo, byte[]? seal) => Build(claim, (document, regular, bold, images) =>
    {
        DrawInvoice(new PdfCanvas(document.AddPage(PageSize.A4, false), regular, bold, images), claim, logo, seal);
        DrawApplication(new PdfCanvas(document.AddPage(PageSize.A4), regular, bold, images), claim, logo, seal);
        DrawBoq(() => new PdfCanvas(document.AddPage(PageSize.A4), regular, bold, images), claim, logo);
    });

    private static byte[] Build(ProgressClaimResponse claim, Action<PdfDocumentBuilder, PdfDocumentBuilder.AddedFont, PdfDocumentBuilder.AddedFont, Dictionary<byte[], PdfPageBuilder.AddedImage>> draw)
    {
        var p = claim.Parties;
        foreach (var text in new[] { p.CompanyName, p.CompanyMobile, p.CompanyEmail, p.CompanyAddress, p.CompanyTrn, p.SignerName, p.SignerTitle, p.Reviewer,
                     p.ClientName, p.ProjectName, p.LpoNumber, p.SectionTitle, p.Scope, p.CompanySubtitle, p.ClientTrn, p.ClientAddress, claim.Figures.Stage1.Label, claim.Figures.Stage2.Label }
                     .Concat(claim.Lines.SelectMany(l => new[] { l.Floor, l.ItemCode })))
            PdfText.EnsurePrintable(text);
        try
        {
            using var document = new PdfDocumentBuilder();
            var regular = document.AddTrueTypeFont(PdfText.Font("Regular"));
            var bold = document.AddTrueTypeFont(PdfText.Font("Bold"));
            draw(document, regular, bold, new Dictionary<byte[], PdfPageBuilder.AddedImage>());
            return document.Build();
        }
        catch (InvalidOperationException ex) when (ex.Message.StartsWith("The font does not contain a character:", StringComparison.Ordinal))
        {
            throw new PdfTextNotSupportedException(ex);
        }
    }

    // ----- progress invoice (landscape, 842 × 595) ---------------------------------------------------------

    private const double LRight = 806;

    /// <summary>Column right edges after the description column; the description runs from Left to <see cref="DescRight"/>.</summary>
    private const double DescRight = 214;
    private static readonly double[] Cols = [262, 304, 358, 420, 480, 540, 596, 652, 708, 752, LRight];
    private static readonly string[][] Heads =
    [
        ["Weight"], ["Rate", "(AED/m²)"], ["Qty as per", "LPO (m²)"], ["Amount as", "per LPO"], ["Amount", "paid"], ["Amount", "pending"],
        ["Overall", "installed"], ["Previous", "claimed"], ["Current", "claimed"], ["Pending", "qty"], ["This invoice", "amount"],
    ];

    private static void DrawInvoice(PdfCanvas cv, ProgressClaimResponse claim, byte[]? logo, byte[]? seal)
    {
        var p = claim.Parties;
        var f = claim.Figures;
        var y = Letterhead(cv, p, logo, LRight, 566, "PROGRESS INVOICE", claim.Number, Badge(claim));

        // Claim details: two columns of label / value.
        y -= 14;
        cv.Fill(Left, y - 50, LRight - Left, 50, PdfStyle.Panel);
        Pair(cv, "Client", p.ClientName, Left + 10, y - 14, 330);
        Pair(cv, "Project", p.ProjectName, Left + 10, y - 28, 330);
        Pair(cv, "LPO reference", p.LpoNumber, Left + 10, y - 42, 330);
        Pair(cv, "Date", claim.ClaimDate.ToString("dd MMMM yyyy", CultureInfo.InvariantCulture), 470, y - 14, 300);
        Pair(cv, "Invoice no.", claim.Number, 470, y - 28, 300);
        Pair(cv, "Claim month", MonthName(claim.ClaimMonth), 470, y - 42, 300);
        y -= 66;

        // Table header.
        const double headHeight = 30;
        cv.Fill(Left, y - headHeight, LRight - Left, headHeight, PdfStyle.Teal);
        cv.Text("Description", Left + 6, y - 18, 7.2, true, PdfStyle.White);
        for (var i = 0; i < Cols.Length; i++)
        {
            var head = Heads[i];
            for (var j = 0; j < head.Length; j++)
                cv.RightText(head[j], Cols[i] - 4, y - (head.Length == 1 ? 18 : 13 + j * 9), 7, true, PdfStyle.White);
        }
        y -= headHeight;

        // Section title.
        cv.Fill(Left, y - 16, LRight - Left, 16, PdfStyle.TealPale);
        cv.Text(cv.Fit(p.SectionTitle, LRight - Left - 12, 7.6, true), Left + 6, y - 11, 7.6, true, PdfStyle.Teal);
        y -= 16;

        foreach (var s in new[] { f.Stage1, f.Stage2 })
        {
            var label = cv.Wrap($"{s.Label} (weightage {Num0(s.Weight)}%)", DescRight - Left - 10, 7.6);
            var height = Math.Max(22, label.Count * 9.5 + 10);
            for (var i = 0; i < label.Count; i++) cv.Text(label[i], Left + 6, y - 13 - i * 9.5, 7.6);
            var values = new[] { Num0(s.Weight) + "%", Num(s.Rate), Num(s.LpoQty), Num(s.LpoAmount), Num(s.PaidAmount), Num(s.PendingAmount),
                Num(s.OverallQty), Num(s.PreviousQty), Num(s.CurrentQty), Num(s.PendingQty), Num(s.CurrentAmount) };
            for (var i = 0; i < values.Length; i++)
            {
                var strong = i is 8 or 10;
                if (i == 8) cv.Fill(Cols[7] + 0.5, y - height + 0.5, Cols[8] - Cols[7] - 1, height - 1, PdfStyle.AmberTint);
                cv.RightText(values[i], Cols[i] - 4, y - 13, 7.6, strong);
            }
            y -= height;
            cv.Rule(Left, LRight, y, 0.4, PdfStyle.Hairline);
        }

        // Total row.
        cv.Fill(Left, y - 18, LRight - Left, 18, PdfStyle.Stripe);
        cv.Text($"Total cost: {Num0(f.TotalRate)} / m²", Left + 6, y - 12, 7.6, true);
        cv.RightText(Num(f.TotalRate), Cols[1] - 4, y - 12, 7.6, true);
        cv.RightText(Num(f.LpoAmount), Cols[3] - 4, y - 12, 7.6, true);
        cv.RightText(Num(f.PaidAmount), Cols[4] - 4, y - 12, 7.6, true);
        cv.RightText(Num(f.PendingAmount), Cols[5] - 4, y - 12, 7.6, true);
        cv.RightText(Num(f.SubTotal), Cols[10] - 4, y - 12, 7.6, true);
        y -= 18;
        cv.Rule(Left, LRight, y, 0.8, PdfStyle.Teal);

        // Amount to claim.
        y -= 8;
        foreach (var (label, value, strong) in new[]
                 {
                     ("Amount without VAT", f.SubTotal, false), ("VAT 5%", f.Vat, false), ("Total amount to claim (AED)", f.Total, true),
                 })
        {
            if (strong) cv.Fill(560, y - 18, LRight - 560, 18, PdfStyle.Teal);
            var color = strong ? PdfStyle.White : PdfStyle.Ink;
            cv.Text(label, 568, y - 12.5, 8, strong, color);
            cv.RightText(Num(value), LRight - 6, y - 12.5, strong ? 9 : 8, true, color);
            y -= 18;
            if (!strong) cv.Rule(560, LRight, y, 0.4, PdfStyle.Hairline);
        }

        // Signatures: prepared by (with the stamp), reviewed by.
        var top = Math.Min(y - 18, 150);
        cv.Text("Prepared by", Left, top, 7.2, true, PdfStyle.Teal);
        var line = top - 13;
        foreach (var text in new[]
                 {
                     p.CompanyName, p.SignerName.Length > 0 ? p.SignerName : "", p.SignerTitle.Length > 0 ? "Designation: " + p.SignerTitle : "",
                     p.CompanyMobile.Length > 0 ? "Phone: " + p.CompanyMobile : "", p.CompanyEmail.Length > 0 ? "Email: " + p.CompanyEmail : "",
                 })
        {
            if (text.Length == 0) continue;
            cv.Text(cv.Fit(text, 330, 7.8, text == p.CompanyName), Left, line, 7.8, text == p.CompanyName);
            line -= 11;
        }
        if (seal is { Length: > 0 }) Stamp(cv, seal, 390, Math.Max(line - 6, 40), 80);

        const double box = 560;
        cv.Text("Reviewed / approved by", box, top, 7.2, true, PdfStyle.Teal);
        cv.Text(cv.Fit(p.Reviewer, LRight - box, 7.8), box, top - 13, 7.8);
        cv.Rule(box, LRight, 58, 0.6, PdfStyle.Ink);
        cv.Text("Name and signature", box, 47, 7.2, false, PdfStyle.Muted);
    }

    // ----- payment application (portrait, 595 × 842) ---------------------------------------------------------

    private static readonly double[] PaCols = [70, 300, 390, 470, 559]; // right edges of SL, description, to date, previous, this claim

    private static void DrawApplication(PdfCanvas cv, ProgressClaimResponse claim, byte[]? logo, byte[]? seal)
    {
        var p = claim.Parties;
        var f = claim.Figures;
        var number = claim.Number.Length > 3 ? claim.Number[3..].TrimStart('0').PadLeft(4, '0') : claim.Number;
        var y = Letterhead(cv, p, logo, PRight, 808, "PAYMENT APPLICATION", "PA No. " + number, Badge(claim));

        // To (the client) on the left; the application's references on the right, as the tax invoice lays out its parties.
        y -= 16;
        const double height = 104;
        cv.Fill(Left, y - height, 255, height, PdfStyle.Panel);
        cv.Fill(Left + 268, y - height, PRight - Left - 268, height, PdfStyle.Panel);
        cv.Text("TO", Left + 12, y - 16, 6.8, true, PdfStyle.Muted);
        var by = y - 30;
        foreach (var l in cv.Wrap(p.ClientName, 230, 9.5, true).Take(2)) { cv.Text(l, Left + 12, by, 9.5, true); by -= 12; }
        foreach (var l in cv.Wrap(p.ClientAddress, 230, 8.5).Take(3)) { if (l.Length > 0) { cv.Text(l, Left + 12, by, 8.5, false, PdfStyle.Muted); by -= 11; } }
        if (p.ClientTrn.Length > 0) cv.Text("VAT no: " + p.ClientTrn, Left + 12, by, 8.5);

        var x = Left + 268 + 12;
        var ry = y - 16;
        foreach (var (label, value) in new[]
                 {
                     ("PA no.", number), ("Date", claim.ClaimDate.ToString("dd MMM yyyy", CultureInfo.InvariantCulture)), ("LPO no.", p.LpoNumber),
                     ("LPO date", p.LpoDate?.ToString("dd MMM yyyy", CultureInfo.InvariantCulture) ?? ""), ("Work done in", MonthName(claim.ClaimMonth)),
                     ("VAT register no.", p.CompanyTrn), ("Project", p.ProjectName),
                 })
        {
            cv.Text(label, x, ry, 8, false, PdfStyle.Muted);
            cv.Text(cv.Fit(value.Length == 0 ? "-" : value, 160, 8.5, true), x + 80, ry, 8.5, true);
            ry -= 13;
        }
        y -= height;

        // The amounts: to date (everything certified before plus this claim), previous, and this claim.
        y -= 14;
        cv.Fill(Left, y - 22, PRight - Left, 22, PdfStyle.Teal);
        cv.Text("SL", Left + 8, y - 14.5, 8, true, PdfStyle.White);
        cv.Text("Description", PaCols[0] + 6, y - 14.5, 8, true, PdfStyle.White);
        cv.RightText("To date (AED)", PaCols[2] - 6, y - 14.5, 8, true, PdfStyle.White);
        cv.RightText("Previous (AED)", PaCols[3] - 6, y - 14.5, 8, true, PdfStyle.White);
        cv.RightText("This claim (AED)", PaCols[4] - 6, y - 14.5, 8, true, PdfStyle.White);
        y -= 22;

        var previous = f.PaidAmount;
        var toDate = previous + f.SubTotal;
        foreach (var (sl, text, a, b, c) in new (string, string, string, string, string)[]
                 {
                     ("1", p.Scope, Num(toDate), Num(previous), Num(f.SubTotal)),
                     ("2", "Variation works", "", "", Num(0)),
                 })
        {
            var wrapped = cv.Wrap(text, PaCols[1] - PaCols[0] - 12, 8.5);
            var rowHeight = Math.Max(1, wrapped.Count) * 11 + 9;
            cv.Text(sl, Left + 8, y - 14, 8.5);
            for (var i = 0; i < wrapped.Count; i++) cv.Text(wrapped[i], PaCols[0] + 6, y - 14 - i * 11, 8.5);
            cv.RightText(a, PaCols[2] - 6, y - 14, 8.5);
            cv.RightText(b, PaCols[3] - 6, y - 14, 8.5);
            cv.RightText(c, PaCols[4] - 6, y - 14, 8.5, true);
            y -= rowHeight;
            cv.Rule(Left, PRight, y, 0.4, PdfStyle.Hairline);
        }

        // Totals, as on the tax invoice.
        y -= 20;
        const double labelX = 350;
        void Row(string label, string value, bool strong = false, bool band = false)
        {
            if (band) cv.Fill(labelX - 8, y - 6, PRight - labelX + 8, 20, PdfStyle.Panel);
            cv.Text(label, labelX, y, 9, strong);
            cv.RightText(value, PRight - 6, y, 9, strong);
            y -= 20;
        }
        Row("Total", Num(f.SubTotal));
        Row("VAT 5%", Num(f.Vat));
        Row("Net amount", "AED " + Num(f.Total), true, true);

        // Work done, signed for the company, with the stamp.
        y -= 14;
        cv.Text($"Work done for {MonthName(claim.ClaimMonth)}", Left, y, 9, true);
        y -= 24;
        cv.Text(cv.Fit(p.CompanyName, 320, 8.5, true), Left, y, 8.5, true);
        y -= 12;
        if (p.SignerName.Length > 0) { cv.Text(cv.Fit(p.SignerName, 320, 8.5), Left, y, 8.5); y -= 11; }
        if (p.SignerTitle.Length > 0) { cv.Text(cv.Fit(p.SignerTitle, 320, 8, false), Left, y, 8, false, PdfStyle.Muted); y -= 11; }
        if (seal is { Length: > 0 }) Stamp(cv, seal, Left, Math.Max(y - 100, 40), 92);
    }

    // ----- BOQ annex (portrait, 595 × 842) ------------------------------------------------------------------

    private const double PRight = 559;
    private static readonly (string Head, double Right, bool Number)[] BoqCols =
    [
        ("SL", 58, true), ("Floor", 128, false), ("Item", 178, false), ("Width", 216, true), ("Height", 254, true), ("Area/unit", 298, true),
        ("Aligned", 338, true), ("Installed", 382, true), ("Aligned m²", 434, true), ("Installed m²", 490, true), ("Amount", PRight, true),
    ];

    private static void DrawBoq(Func<PdfCanvas> newPage, ProgressClaimResponse claim, byte[]? logo)
    {
        var p = claim.Parties;
        var f = claim.Figures;
        var cv = newPage();
        var y = Letterhead(cv, p, logo, PRight, 808, "BOQ ANNEX", claim.Number, Badge(claim));
        y -= 16;
        cv.Text(cv.Fit($"{p.ProjectName}: {p.Scope}", PRight - Left, 9, true), Left, y, 9, true);
        y -= 12;
        cv.Text(cv.Fit($"{p.SectionTitle} · claim month {MonthName(claim.ClaimMonth)} · unit rate {Num(f.TotalRate)} AED/m² " +
                       $"({Num(f.Stage1.Rate)} aligned + {Num(f.Stage2.Rate)} installed)", PRight - Left, 7.8), Left, y, 7.8, false, PdfStyle.Muted);
        y -= 10;
        y = BoqHeader(cv, y);

        var rows = claim.Lines.Where(l => l.AlignedQty > 0 || l.InstalledQty > 0).ToList();
        var sl = 0;
        string? floor = null;
        decimal aligned = 0, installed = 0, amount = 0;
        foreach (var l in rows)
        {
            if (y < 70) { cv = newPage(); y = BoqHeader(cv, 806); floor = null; }
            var a = ProgressClaimCalculator.Money(l.AlignedQty * l.UnitArea);
            var n = ProgressClaimCalculator.Money(l.InstalledQty * l.UnitArea);
            var value = ProgressClaimCalculator.Money(a * f.Stage1.Rate) + ProgressClaimCalculator.Money(n * f.Stage2.Rate);
            aligned += a; installed += n; amount += value;
            var newFloor = !string.Equals(l.Floor, floor, StringComparison.OrdinalIgnoreCase);
            if (newFloor && floor is not null) cv.Rule(Left, PRight, y, 0.8, PdfStyle.TealPale);
            if (newFloor) sl++;
            var cells = new[]
            {
                newFloor ? sl.ToString(CultureInfo.InvariantCulture) : "", newFloor ? l.Floor : "", l.ItemCode, l.Width.ToString(CultureInfo.InvariantCulture),
                l.Height.ToString(CultureInfo.InvariantCulture), l.UnitArea.ToString("0.00##", CultureInfo.InvariantCulture),
                l.AlignedQty.ToString(CultureInfo.InvariantCulture), l.InstalledQty.ToString(CultureInfo.InvariantCulture), Num(a), Num(n), Num(value),
            };
            BoqRow(cv, y, cells, strong: false);
            floor = l.Floor;
            y -= 15;
            cv.Rule(Left, PRight, y, 0.3, PdfStyle.Hairline);
        }

        if (y < 90) { cv = newPage(); y = 806; }
        cv.Fill(Left, y - 18, PRight - Left, 18, PdfStyle.Teal);
        cv.Text("Total", Left + 4, y - 12.5, 8, true, PdfStyle.White);
        cv.RightText(f.AlignedUnits.ToString(CultureInfo.InvariantCulture), BoqCols[6].Right - 4, y - 12.5, 7.8, true, PdfStyle.White);
        cv.RightText(f.InstalledUnits.ToString(CultureInfo.InvariantCulture), BoqCols[7].Right - 4, y - 12.5, 7.8, true, PdfStyle.White);
        cv.RightText(Num(aligned), BoqCols[8].Right - 4, y - 12.5, 7.8, true, PdfStyle.White);
        cv.RightText(Num(installed), BoqCols[9].Right - 4, y - 12.5, 7.8, true, PdfStyle.White);
        cv.RightText(Num(amount), BoqCols[10].Right - 4, y - 12.5, 7.8, true, PdfStyle.White);
        y -= 30;
        cv.Text($"The total equals the progress invoice's amount without VAT ({Num(f.SubTotal)} AED).", Left, y, 7.4, false, PdfStyle.Muted);
    }

    private static double BoqHeader(PdfCanvas cv, double y)
    {
        cv.Fill(Left, y - 18, PRight - Left, 18, PdfStyle.Teal);
        var left = Left;
        foreach (var (head, right, number) in BoqCols)
        {
            if (number) cv.RightText(head, right - 4, y - 12, 7, true, PdfStyle.White);
            else cv.Text(head, left + 4, y - 12, 7, true, PdfStyle.White);
            left = right;
        }
        return y - 18;
    }

    private static void BoqRow(PdfCanvas cv, double y, string[] cells, bool strong)
    {
        var left = Left;
        for (var i = 0; i < BoqCols.Length; i++)
        {
            var (_, right, number) = BoqCols[i];
            if (cells[i].Length > 0)
            {
                if (number) cv.RightText(cells[i], right - 4, y - 10.5, 7.6, strong || i >= 9);
                else cv.Text(cv.Fit(cells[i], right - left - 8, 7.6, i == 1), left + 4, y - 10.5, 7.6, i == 1);
            }
            left = right;
        }
    }

    // ----- shared ---------------------------------------------------------------------------------------------

    /// <summary>
    /// The tax invoice's letterhead: logo, company name, subtitle, mobile, email, address and TRN on the left; the document title,
    /// number and badge on the right; the accent rule below. The claim's documents and the tax invoice read as one family.
    /// </summary>
    private static double Letterhead(PdfCanvas cv, ProgressClaimParties p, byte[]? logo, double right, double top, string title, string number, string badge)
    {
        var textLeft = Left;
        if (logo is { Length: > 8 })
        {
            cv.Logo(logo, Left, top - 51, Left + 70, top);
            textLeft = Left + 82;
        }
        var y = top - 11;
        foreach (var l in cv.Wrap(p.CompanyName, 280, 11.5, true)) { cv.Text(l, textLeft, y, 11.5, true, PdfStyle.Teal); y -= 13.5; }
        foreach (var l in new[]
                 {
                     p.CompanySubtitle, p.CompanyMobile.Length > 0 ? "Mobile: " + p.CompanyMobile : "", p.CompanyEmail.Length > 0 ? "Email: " + p.CompanyEmail : "",
                     p.CompanyAddress, p.CompanyTrn.Length > 0 ? "TRN: " + p.CompanyTrn : "",
                 })
        {
            if (string.IsNullOrWhiteSpace(l)) continue;
            cv.Text(cv.Fit(l, 300, 7.8), textLeft, y, 7.8, false, PdfStyle.Muted);
            y -= 10.5;
        }
        cv.RightText(title, right, top - 11, 16, true, PdfStyle.Teal);
        cv.RightText(number, right, top - 28, 10, true);
        if (badge.Length > 0)
        {
            var width = cv.Width(badge, 7, true) + 18;
            cv.Outline(right - width, top - 50, width, 14, 0.9, PdfStyle.Amber);
            cv.Text(badge, right - width + 9, top - 45.5, 7, true, PdfStyle.Amber);
        }
        var rule = Math.Min(top - 57, y - 2);
        cv.Rule(Left, right, rule, 0.6, PdfStyle.Hairline);
        cv.Rule(Left, Left + 64, rule, 2.4, PdfStyle.Teal);
        return rule;
    }

    private static string Badge(ProgressClaimResponse claim) => claim.Status == ProgressClaimStatuses.Draft ? "DRAFT" : "";

    private static void Pair(PdfCanvas cv, string label, string value, double x, double y, double width)
    {
        cv.Text(label, x, y, 7.4, false, PdfStyle.Muted);
        cv.Text(cv.Fit(value, width - 90, 8.2, true), x + 82, y, 8.2, true);
    }

    private static void Stamp(PdfCanvas cv, byte[] seal, double left, double bottom, double box)
    {
        var size = LetterPdf.ImageSize.Read(seal);
        if (size is null) return;
        var scale = Math.Min(box / size.Value.Width, box / size.Value.Height);
        var w = size.Value.Width * scale;
        var h = size.Value.Height * scale;
        try
        {
            if (size.Value.Jpeg) cv.Jpeg(seal, left, bottom, w, h);
            else cv.Image(seal, left, bottom, left + w, bottom + h);
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or NotSupportedException)
        {
            // An unreadable stamp is left out rather than failing the document.
        }
    }

    private static string MonthName(string month) =>
        DateOnly.ParseExact(month + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture).ToString("MMMM yyyy", CultureInfo.InvariantCulture);

    private static string Num(decimal value) => value.ToString("N2", CultureInfo.InvariantCulture);
    private static string Num0(decimal value) => value.ToString("0.##", CultureInfo.InvariantCulture);
}
