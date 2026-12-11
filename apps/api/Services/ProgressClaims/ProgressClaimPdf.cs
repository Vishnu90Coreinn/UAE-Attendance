using System.Globalization;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using UglyToad.PdfPig.Content;
using UglyToad.PdfPig.Writer;

namespace HrPayroll.Api.Services;

/// <summary>
/// What a claim prints, as one PDF: the progress invoice (A4 landscape, laid out like the client's Excel cover page), the payment
/// application (A4 portrait, the to-date / previous / this-claim amounts) and the BOQ annex (A4 portrait, the shutters counted in
/// the claim; on a running-metre LPO, the metres of each part floor by floor). All print from the same figures, so their totals agree.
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
                     p.ClientName, p.ProjectName, p.LpoNumber, p.SectionTitle, p.Scope, p.CompanySubtitle, p.ClientTrn, p.ClientAddress }
                     .Concat(claim.Figures.Stages.Select(s => s.Label))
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

    /// <summary>
    /// Column right edges after the description column; the description runs from Left to <see cref="DescRight"/>. The columns
    /// and their headings follow the client's own progress invoice sheet, with the weightage in the description, not a column.
    /// </summary>
    private const double DescRight = 262;
    private static readonly double[] Cols = [300, 352, 414, 474, 534, 592, 650, 706, 752, LRight];
    private static readonly string[][] Heads =
    [
        ["Rate"], ["Qty As", "per LPO"], ["Total", "Amount As", "per LPO"], ["Total", "Amount", "Paid"], ["Total", "Amount", "Pending"],
        ["OverAll", "Total", "Installed QTY"], ["Total", "Previous", "Claimed QTY"], ["Current", "Claimed QTY", "(SQM)"], ["Total", "Pending", "QTY"],
        ["Current", "Invoice", "Amount"],
    ];

    /// <summary>The two columns the client's sheet highlights: this month's quantity and this invoice's amount.</summary>
    private static bool Highlighted(int column) => column is 7 or 9;

    private static void DrawInvoice(PdfCanvas cv, ProgressClaimResponse claim, byte[]? logo, byte[]? seal)
    {
        var p = claim.Parties;
        var f = claim.Figures;
        var metres = f.Unit == ProgressUnits.LinearMetre;
        var y = Letterhead(cv, p, logo, LRight, 566, "PROGRESS INVOICE", claim.Number, Badge(claim));

        // Claim details: two columns of label / value.
        y -= 14;
        cv.Fill(Left, y - 50, LRight - Left, 50, PdfStyle.Panel);
        Pair(cv, "Client", p.ClientName, Left + 10, y - 14, 330);
        Pair(cv, "Project", p.ProjectName, Left + 10, y - 28, 330);
        Pair(cv, "LPO reference", p.LpoNumber, Left + 10, y - 42, 330);
        Pair(cv, "Date", claim.ClaimDate.ToString("dd MMMM yyyy", CultureInfo.InvariantCulture), 470, y - 14, 300);
        Pair(cv, "Invoice no.", InvoiceNo(claim), 470, y - 28, 300);
        Pair(cv, "Claim month", MonthName(claim.ClaimMonth), 470, y - 42, 300);
        y -= 66;

        // Table header, up to three lines a heading, centred in the band.
        const double headHeight = 38;
        cv.Fill(Left, y - headHeight, LRight - Left, headHeight, PdfStyle.Teal);
        cv.Text("Description", Left + 6, y - 21.5, 7.4, true, PdfStyle.White);
        for (var i = 0; i < Cols.Length; i++)
        {
            var head = metres && i == 7 ? ["Current", "Claimed QTY", "(LM)"] : Heads[i];
            var first = y - headHeight / 2 + (head.Length - 1) * 4.5 - 2.5;
            for (var j = 0; j < head.Length; j++)
                cv.RightText(head[j], Cols[i] - 4, first - j * 9, 7, true, PdfStyle.White);
        }
        y -= headHeight;

        // Section title.
        cv.Fill(Left, y - 16, LRight - Left, 16, PdfStyle.TealPale);
        cv.Text(cv.Fit(p.SectionTitle, LRight - Left - 12, 7.6, true), Left + 6, y - 11, 7.6, true, PdfStyle.Teal);
        y -= 16;

        foreach (var s in f.Stages)
        {
            // Running-metre parts are priced in AED on the LPO, so they carry no percentage.
            var label = cv.Wrap(metres ? s.Label : $"{s.Label} (Weightage {Num0(s.Weight)}%)", DescRight - Left - 10, 7.6);
            var height = Math.Max(22, label.Count * 9.5 + 10);
            for (var i = 0; i < label.Count; i++) cv.Text(label[i], Left + 6, y - 13 - i * 9.5, 7.6);
            var values = new[] { Num(s.Rate), Num(s.LpoQty), Num(s.LpoAmount), Num(s.PaidAmount), Num(s.PendingAmount),
                Num(s.OverallQty), Num(s.PreviousQty), Num(s.CurrentQty), Num(s.PendingQty), Num(s.CurrentAmount) };
            for (var i = 0; i < values.Length; i++)
            {
                if (Highlighted(i)) cv.Fill((i == 0 ? DescRight : Cols[i - 1]) + 0.5, y - height + 0.5, Cols[i] - (i == 0 ? DescRight : Cols[i - 1]) - 1, height - 1, PdfStyle.AmberTint);
                cv.RightText(values[i], Cols[i] - 4, y - 13, 7.6, Highlighted(i));
            }
            y -= height;
            cv.Rule(Left, LRight, y, 0.4, PdfStyle.Hairline);
        }

        // Total row, as on the client's sheet: the rate and the LPO value, then the amount without VAT.
        cv.Fill(Left, y - 18, LRight - Left, 18, PdfStyle.Stripe);
        cv.Text($"Total Cost: {Num0(f.TotalRate)} / {(metres ? "LM" : "Sqm")}", Left + 6, y - 12, 7.6, true);
        cv.RightText(Num(f.TotalRate), Cols[0] - 4, y - 12, 7.6, true);
        cv.RightText(Num(f.LpoAmount), Cols[2] - 4, y - 12, 7.6, true);
        const string withoutVat = "Total Amount without VAT";
        cv.Text(withoutVat, (Cols[2] + Cols[6]) / 2 - cv.Width(withoutVat, 7.6, true) / 2, y - 12, 7.6, true);
        cv.Fill(Cols[8] + 0.5, y - 17.5, Cols[9] - Cols[8] - 1, 17, PdfStyle.AmberTint);
        cv.RightText(Num(f.SubTotal), Cols[9] - 4, y - 12, 7.6, true);
        y -= 18;
        cv.Rule(Left, LRight, y, 0.8, PdfStyle.Teal);

        // Amount to claim, full width with the figures under the invoice amount column.
        foreach (var (text, value, strong) in new[]
                 {
                     ("Current Month Claimed Amount", f.SubTotal, false), ("VAT 5%", f.Vat, false), ("Total Amount to claim (AED)", f.Total, true),
                 })
        {
            if (strong) cv.Fill(Left, y - 18, LRight - Left, 18, PdfStyle.Teal);
            var color = strong ? PdfStyle.White : PdfStyle.Ink;
            cv.RightText(text, Cols[8] - 4, y - 12.5, 8, strong, color);
            cv.RightText(Num(value), LRight - 4, y - 12.5, strong ? 9 : 8, true, color);
            y -= 18;
            if (!strong) cv.Rule(Left, LRight, y, 0.4, PdfStyle.Hairline);
        }

        // Signatures: prepared by, with the stamp under the email as on the client's sheet; reviewed by.
        var top = y - 22;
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
        if (seal is { Length: > 0 }) Stamp(cv, seal, Left, Math.Max(line + 4 - 76, 24), 76);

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
        var number = InvoiceNo(claim);
        var y = Letterhead(cv, p, logo, PRight, 808, "PAYMENT APPLICATION", "Invoice No. " + number, Badge(claim));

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
                     ("Invoice no.", number), ("Date", claim.ClaimDate.ToString("dd MMM yyyy", CultureInfo.InvariantCulture)), ("LPO no.", p.LpoNumber),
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

    /// <summary>The client's own BOQ sheet: one quantity a shutter type, its size and area, the unit rate and the total.</summary>
    private static readonly (string Head, double Right, bool Number)[] BoqCols =
    [
        ("SL No", 76, false), ("Floor", 124, false), ("Item", 196, false), ("QTY", 236, true), ("Width", 288, true), ("Height", 340, true),
        ("Area", 392, true), ("Unit Rate", 460, true), ("Total", PRight, true),
    ];

    private static void DrawBoq(Func<PdfCanvas> newPage, ProgressClaimResponse claim, byte[]? logo)
    {
        if (claim.Figures.Unit == ProgressUnits.LinearMetre) { DrawMetreBoq(newPage, claim, logo); return; }
        var p = claim.Parties;
        var f = claim.Figures;
        var cv = newPage();
        var y = Letterhead(cv, p, logo, PRight, 808, "BOQ ANNEX", "", Badge(claim));

        y = BoqHeader(cv, BoqTitle(cv, p, y), BoqCols);

        // One row a shutter type, as the client asks: aligned and installed are not claimed apart, so they are never split into
        // two rows. QTY is the shutters of that type in the claim; the rate is the blended rate (the full rate when every shutter
        // is both aligned and installed), so the row still reads QTY x Area x Unit Rate = Total and the rows sum to the invoice.
        var rows = claim.Lines.Where(l => l.AlignedQty > 0 || l.InstalledQty > 0).Select(l =>
        {
            var qty = Math.Max(l.AlignedQty, l.InstalledQty);
            var value = ProgressClaimCalculator.Money(ProgressClaimCalculator.Money(l.AlignedQty * l.UnitArea) * f.Stage1.Rate)
                      + ProgressClaimCalculator.Money(ProgressClaimCalculator.Money(l.InstalledQty * l.UnitArea) * f.Stage2.Rate);
            var rate = l.AlignedQty == l.InstalledQty ? f.TotalRate : value / (qty * l.UnitArea);
            return (Line: l, Item: l.ItemCode, Qty: qty, Rate: rate, Value: value);
        }).ToList();

        var sl = 0;
        string? floor = null;
        decimal amount = 0;
        var units = 0;
        foreach (var (l, item, qty, rate, value) in rows)
        {
            if (y < 70) { cv = newPage(); y = BoqHeader(cv, 806, BoqCols); floor = null; }
            amount += value;
            units += qty;
            var newFloor = !string.Equals(l.Floor, floor, StringComparison.OrdinalIgnoreCase);
            if (newFloor && floor is not null) cv.Rule(Left, PRight, y, 0.8, PdfStyle.TealPale);
            if (newFloor) sl++;
            var cells = new[]
            {
                newFloor ? sl.ToString(CultureInfo.InvariantCulture) : "", newFloor ? FloorNumber(l.Floor) : "", item, qty.ToString(CultureInfo.InvariantCulture),
                l.Width.ToString(CultureInfo.InvariantCulture), l.Height.ToString(CultureInfo.InvariantCulture),
                l.UnitArea.ToString("0.00##", CultureInfo.InvariantCulture), Num0(rate), Num(value),
            };
            BoqRow(cv, y, cells);
            floor = l.Floor;
            y -= 15;
            cv.Rule(Left, PRight, y, 0.3, PdfStyle.Hairline);
        }

        if (y < 90) { cv = newPage(); y = 806; }
        cv.Fill(Left, y - 18, PRight - Left, 18, PdfStyle.Teal);
        cv.Text("Total", Left + 4, y - 12.5, 8, true, PdfStyle.White);
        cv.RightText(units.ToString(CultureInfo.InvariantCulture), BoqCols[3].Right - 4, y - 12.5, 7.8, true, PdfStyle.White);
        cv.RightText(Num(amount), BoqCols[8].Right - 4, y - 12.5, 7.8, true, PdfStyle.White);
        y -= 30;
        cv.Text($"The total equals the progress invoice's amount without VAT ({Num(f.SubTotal)} AED). Claim month {MonthName(claim.ClaimMonth)}.",
            Left, y, 7.4, false, PdfStyle.Muted);
    }

    /// <summary>The running-metre BOQ: for each floor, a row a part with the metres done, its rate and the amount.</summary>
    private static readonly (string Head, double Right, bool Number)[] MetreCols =
    [
        ("SL No", 76, false), ("Floor", 150, false), ("Description", 360, false), ("QTY (LM)", 420, true), ("Unit Rate", 478, true), ("Total", PRight, true),
    ];

    private static void DrawMetreBoq(Func<PdfCanvas> newPage, ProgressClaimResponse claim, byte[]? logo)
    {
        var p = claim.Parties;
        var f = claim.Figures;
        var stages = f.Stages;
        var cv = newPage();
        var y = Letterhead(cv, p, logo, PRight, 808, "BOQ ANNEX", "", Badge(claim));
        y = BoqHeader(cv, BoqTitle(cv, p, y), MetreCols);

        // Each row is the part's running total less what the rows above came to, so the rows add up to the invoice to the fils.
        var done = new decimal[stages.Count];
        var sl = 0;
        decimal amount = 0;
        foreach (var line in claim.Lines.Where(l => l.Metres1 > 0 || l.Metres2 > 0 || l.Metres3 > 0))
        {
            var metres = new[] { line.Metres1, line.Metres2, line.Metres3 };
            sl++;
            var firstOfFloor = true;
            for (var i = 0; i < stages.Count; i++)
            {
                if (metres[i] <= 0) continue;
                var value = ProgressClaimCalculator.Money((done[i] + metres[i]) * stages[i].Rate) - ProgressClaimCalculator.Money(done[i] * stages[i].Rate);
                done[i] += metres[i];
                amount += value;
                var label = cv.Wrap(stages[i].Label, MetreCols[2].Right - MetreCols[1].Right - 8, 7.6);
                var height = Math.Max(1, label.Count) * 9.5 + 5.5;
                if (y - height < 55) { cv = newPage(); y = BoqHeader(cv, 806, MetreCols); firstOfFloor = true; }
                if (firstOfFloor)
                {
                    cv.Text(sl.ToString(CultureInfo.InvariantCulture), Left + 4, y - 10.5, 7.6);
                    cv.Text(cv.Fit(FloorNumber(line.Floor), MetreCols[1].Right - MetreCols[0].Right - 8, 7.6, true), MetreCols[0].Right + 4, y - 10.5, 7.6, true);
                }
                for (var j = 0; j < label.Count; j++) cv.Text(label[j], MetreCols[1].Right + 4, y - 10.5 - j * 9.5, 7.6);
                cv.RightText(Num(metres[i]), MetreCols[3].Right - 4, y - 10.5, 7.6);
                cv.RightText(Num(stages[i].Rate), MetreCols[4].Right - 4, y - 10.5, 7.6);
                cv.RightText(Num(value), MetreCols[5].Right - 4, y - 10.5, 7.6, true);
                firstOfFloor = false;
                y -= height;
                cv.Rule(Left, PRight, y, 0.3, PdfStyle.Hairline);
            }
            cv.Rule(Left, PRight, y, 0.8, PdfStyle.TealPale);
        }

        // The parts cover the same metres, so their quantities are totalled one by one and only the money is added up.
        if (y - 18 - stages.Count * 13 < 55) { cv = newPage(); y = 806; }
        cv.Fill(Left, y - 18, PRight - Left, 18, PdfStyle.Teal);
        cv.Text("Total", Left + 4, y - 12.5, 8, true, PdfStyle.White);
        cv.RightText(Num(amount), PRight - 4, y - 12.5, 7.8, true, PdfStyle.White);
        y -= 18;
        for (var i = 0; i < stages.Count; i++)
        {
            cv.Text(cv.Fit(stages[i].Label, 320, 7.6), MetreCols[1].Right + 4 - 74, y - 10, 7.6, false, PdfStyle.Muted);
            cv.RightText($"{Num(done[i])} LM", MetreCols[4].Right - 4, y - 10, 7.6);
            cv.RightText(Num(ProgressClaimCalculator.Money(done[i] * stages[i].Rate)), PRight - 4, y - 10, 7.6);
            y -= 13;
        }
        y -= 18;
        cv.Text($"The total equals the progress invoice's amount without VAT ({Num(f.SubTotal)} AED). Claim month {MonthName(claim.ClaimMonth)}.",
            Left, y, 7.4, false, PdfStyle.Muted);
    }

    /// <summary>Title band, as on the client's sheet: the project, then the scope.</summary>
    private static double BoqTitle(PdfCanvas cv, ProgressClaimParties p, double y)
    {
        y -= 12;
        cv.Fill(Left, y - 18, PRight - Left, 18, PdfStyle.Panel);
        Centre(cv, cv.Fit($"Project : {p.ProjectName}", PRight - Left - 12, 9, true), y - 12.5, 9, true);
        y -= 18;
        cv.Fill(Left, y - 18, PRight - Left, 18, PdfStyle.TealPale);
        Centre(cv, cv.Fit(p.Scope, PRight - Left - 12, 9, true), y - 12.5, 9, true, PdfStyle.Teal);
        return y - 18;
    }

    /// <summary>"Floor 16" prints as "16" under the Floor heading, as on the client's sheet.</summary>
    private static string FloorNumber(string floor) =>
        floor.StartsWith("Floor ", StringComparison.OrdinalIgnoreCase) ? floor[6..].Trim() : floor;

    private static void Centre(PdfCanvas cv, string text, double baseline, double size, bool strong, PdfStyle.Rgb? color = null) =>
        cv.Text(text, (Left + PRight) / 2 - cv.Width(text, size, strong) / 2, baseline, size, strong, color);

    private static double BoqHeader(PdfCanvas cv, double y, (string Head, double Right, bool Number)[] columns)
    {
        cv.Fill(Left, y - 18, PRight - Left, 18, PdfStyle.Teal);
        var left = Left;
        foreach (var (head, right, number) in columns)
        {
            if (number) cv.RightText(head, right - 4, y - 12, 7.4, true, PdfStyle.White);
            else cv.Text(head, left + 4, y - 12, 7.4, true, PdfStyle.White);
            left = right;
        }
        return y - 18;
    }

    private static void BoqRow(PdfCanvas cv, double y, string[] cells)
    {
        var left = Left;
        for (var i = 0; i < BoqCols.Length; i++)
        {
            var (_, right, number) = BoqCols[i];
            if (cells[i].Length > 0)
            {
                if (number) cv.RightText(cells[i], right - 4, y - 10.5, 7.6, i == 8);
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
        // The name wraps before the document title on the right, so a long company name never runs into it.
        var nameWidth = Math.Clamp(right - cv.Width(title, 16, true) - 16 - textLeft, 120, 280);
        foreach (var l in cv.Wrap(p.CompanyName, nameWidth, 11.5, true)) { cv.Text(l, textLeft, y, 11.5, true, PdfStyle.Teal); y -= 13.5; }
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
        if (number.Length > 0) cv.RightText(number, right, top - 28, 10, true);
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

    /// <summary>The tax invoice number the client sees: the linked invoice's, else the one kept at submission, else the claim's own.</summary>
    private static string InvoiceNo(ProgressClaimResponse claim) => claim.InvoiceNumber ?? claim.ReservedInvoiceNumber ?? claim.Number;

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
