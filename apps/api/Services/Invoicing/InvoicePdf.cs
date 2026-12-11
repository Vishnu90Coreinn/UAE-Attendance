using System.Globalization;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Dtos;
using Microsoft.Extensions.Options;
using UglyToad.PdfPig.Content;
using UglyToad.PdfPig.Writer;

namespace HrPayroll.Api.Services;

/// <summary>
/// A4 tax invoice built with PdfPig and the embedded Noto Sans (Latin only). The Arabic company name is shown on screen and
/// in the browser's print view but is left out of the PDF; any other text outside Latin raises
/// <see cref="PdfTextNotSupportedException"/> so the caller can answer 422 instead of printing "?".
/// <para>
/// The bank details and signature are pinned to the bottom of the last page. A short invoice is spaced out to use the sheet;
/// as lines are added the spacing tightens to keep one page, and past that the lines run onto further pages.
/// </para>
/// </summary>
public sealed class InvoicePdf(IOptions<InstallationOptions>? options = null)
{
    private readonly InstallationOptions installation = options?.Value ?? new InstallationOptions();

    private const double Left = 36;
    private const double Right = 559;
    private const double DescriptionLeft = 70;
    private const double DescriptionRight = 296;
    private const double SignatureLeft = 389;

    /// <summary>How low a row may reach on a page that does not also carry the totals.</summary>
    private const double RowFloor = 50;

    /// <summary>Spacing steps tried in turn on a single page: 0 is the roomiest, 1 the tightest.</summary>
    private static readonly double[] Steps = [0, 0.25, 0.5, 0.75, 1];

    /// <summary>
    /// The uploaded company stamp (seal) is printed above the authorised signature when one is set. Letters and payslips
    /// do not print it.
    /// </summary>
    public byte[] Generate(InvoiceResponse invoice, byte[]? logo, byte[]? seal = null)
    {
        var c = invoice.Company;
        foreach (var text in new[]
        {
            c.CompanyName, c.CompanySubtitle, c.Mobile, c.Address1, c.Address2, c.Email, c.Trn, c.BankName, c.AccountName, c.AccountNumber, c.Iban,
            invoice.ClientName, invoice.ClientTrn, invoice.ClientAddress, invoice.PaymentTerms, invoice.LpoRef, invoice.PcRef, invoice.Project, invoice.Scope, invoice.Notes,
        }.Concat(invoice.Lines.Select(l => l.Description)))
            PdfText.EnsurePrintable(text);
        try
        {
            foreach (var step in Steps)
                if (Build(invoice, logo, seal, step, paged: false) is { } onePage) return onePage;
            return Build(invoice, logo, seal, 1, paged: true)!;
        }
        catch (InvalidOperationException ex) when (ex.Message.StartsWith("The font does not contain a character:", StringComparison.Ordinal))
        {
            throw new PdfTextNotSupportedException(ex);
        }
    }

    /// <summary>Lays the invoice out at one spacing step. Returns null when it needs a second page and <paramref name="paged"/> is false.</summary>
    private byte[]? Build(InvoiceResponse invoice, byte[]? logo, byte[]? seal, double step, bool paged)
    {
        // A measurement at this step, between its roomiest and tightest values.
        double M(double roomy, double tight) => roomy + (tight - roomy) * step;

        using var document = new PdfDocumentBuilder();
        var regular = document.AddTrueTypeFont(PdfText.Font("Regular"));
        var bold = document.AddTrueTypeFont(PdfText.Font("Bold"));
        var images = new Dictionary<byte[], PdfPageBuilder.AddedImage>();
        var pages = new List<PdfCanvas>();
        PdfCanvas NewPage()
        {
            var page = new PdfCanvas(document.AddPage(PageSize.A4), regular, bold, images);
            pages.Add(page);
            return page;
        }

        var cv = NewPage();
        var vat = InvoiceVatLabels.For(invoice.VatTreatment);
        var mixed = invoice.VatTreatment == InvoiceCalculator.Mixed;
        var taxRows = TaxSummary(invoice);
        var y = Header(cv, invoice, logo);
        y = Parties(cv, invoice, installation.JobReferences, y - M(18, 14), M(140, 122)) - M(18, 12);

        var bank = BankLines(cv, invoice.Company);
        // The footer rule rises when long bank details need more room.
        var footer = Math.Max(M(190, 160), 40 + M(37, 32) + bank.Sum(b => b.Value.Count) * 13.5);

        var words = cv.Wrap(invoice.TotalInWords, 250, 10, true);
        var notes = invoice.Notes.Length > 0 ? cv.Wrap(invoice.Notes, Right - Left, 10) : [];
        var amountRows = invoice.Status == "Issued" ? 5 : 3;
        var totalsHeight = M(24, 16) + Math.Max(amountRows * M(25, 17), 15 + words.Count * 14) + M(10, 4) + 56
            + (notes.Count > 0 ? M(22, 14) + 14 + (notes.Count - 1) * 13 : 0) + 8 + (taxRows.Count - 1) * 18;

        var headHeight = M(28, 22);
        var size = M(10, 9);
        var leading = M(13, 11);
        void TableHeader()
        {
            cv.Fill(Left, y - headHeight, Right - Left, headHeight, PdfStyle.Teal);
            var baseline = y - headHeight / 2 - 3.5;
            var head = M(9.5, 8.5);
            cv.Text("#", Left + 10, baseline, head, true, PdfStyle.White);
            cv.Text("Item & description", DescriptionLeft, baseline, head, true, PdfStyle.White);
            cv.RightText(installation.QuantityLabel, 356, baseline, head, true, PdfStyle.White);
            cv.RightText("Rate (AED)", 420, baseline, head, true, PdfStyle.White);
            cv.RightText(vat.Column, 484, baseline, head, true, PdfStyle.White);
            cv.RightText("Amount", Right - 8, baseline, head, true, PdfStyle.White);
            y -= headHeight;
        }
        void ContinuationPage()
        {
            cv = NewPage();
            var number = (invoice.Number ?? "DRAFT") + " (continued)";
            cv.Text(cv.Fit(invoice.Company.CompanyName, Right - Left - cv.Width(number, 9, true) - 16, 9, true), Left, 808, 9, true, PdfStyle.Teal);
            cv.RightText(number, Right, 808, 9, true);
            PdfLetterhead.Accent(cv, 798);
            y = 784;
        }

        TableHeader();
        var rowsOnPage = 0;
        for (var index = 0; index < invoice.Lines.Count; index++)
        {
            var line = invoice.Lines[index];
            var wrapped = cv.Wrap(line.Description, DescriptionRight - DescriptionLeft, size);
            // A mixed invoice prints each line's rate under its VAT amount, so a row is at least two lines deep.
            var height = Math.Max(wrapped.Count, mixed ? 2 : 1) * leading + M(20, 9);
            // The last row moves over with the totals rather than leaving them on a page without any line.
            var floor = index == invoice.Lines.Count - 1 && rowsOnPage > 0 ? footer + totalsHeight : RowFloor;
            if (y - height < floor)
            {
                if (!paged) return null;
                ContinuationPage();
                TableHeader();
                rowsOnPage = 0;
            }
            var first = y - M(20, 13.5);
            cv.Text(line.LineNo.ToString(CultureInfo.InvariantCulture), Left + 10, first, size);
            for (var i = 0; i < wrapped.Count; i++) cv.Text(wrapped[i], DescriptionLeft, first - i * leading, size);
            cv.RightText(Num(line.Quantity), 356, first, size);
            cv.RightText(Num(line.Rate), 420, first, size);
            cv.RightText(Num(line.Vat), 484, first, size);
            if (mixed) cv.RightText(InvoiceCalculator.RateLabel(line.VatTreatment), 484, first - leading, 8, false, PdfStyle.Muted);
            cv.RightText(Num(line.Amount), Right - 8, first, size, true);
            y -= height;
            cv.Rule(Left, Right, y, 0.4, PdfStyle.Hairline);
            rowsOnPage++;
        }

        if (y - totalsHeight < footer)
        {
            if (!paged) return null;
            ContinuationPage();
        }

        // Amount in words on the left, the amounts on the right.
        y -= M(24, 16);
        cv.Text("Total in words", Left, y, 9, true, PdfStyle.Muted);
        var wordsY = y - 15;
        foreach (var text in words) { cv.Text(text, Left, wordsY, 10, true); wordsY -= 14; }
        void Amount(string label, string value, bool strong = false)
        {
            if (strong) cv.Fill(320, y - M(8, 5), Right - 320, M(24, 16), PdfStyle.Panel);
            cv.Text(label, 330, y, 10.5, strong);
            cv.RightText(value, Right - 8, y, 10.5, strong);
            y -= M(25, 17);
        }
        Amount("Sub total", Num(invoice.SubTotal));
        Amount(vat.Total, Num(invoice.VatTotal));
        Amount("Total", "AED " + Num(invoice.Total), true);
        if (invoice.Status == "Issued")
        {
            Amount("Paid", Num(invoice.AmountPaid));
            Amount("Balance due", "AED " + Num(invoice.BalanceDue), true);
        }
        y = Math.Min(y, wordsY) - M(10, 4);

        cv.Text("Tax summary", Left, y, 10, true, PdfStyle.Teal);
        y -= 9;
        cv.Fill(Left, y - 22, Right - Left, 22, PdfStyle.Panel);
        cv.Text("Tax details", Left + 8, y - 15, 9.5, true);
        cv.RightText("Taxable amount (AED)", 440, y - 15, 9.5, true);
        cv.RightText("Tax amount (AED)", Right - 8, y - 15, 9.5, true);
        y -= 22;
        foreach (var (label, taxable, tax) in taxRows)
        {
            cv.Text(label, Left + 8, y - 16, 10);
            cv.RightText(Num(taxable), 440, y - 16, 10);
            cv.RightText(Num(tax), Right - 8, y - 16, 10);
            y -= 18;
        }
        y -= 7;
        cv.Rule(Left, Right, y, 0.4, PdfStyle.Hairline);

        if (notes.Count > 0)
        {
            y -= M(22, 14);
            cv.Text("Notes", Left, y, 10, true, PdfStyle.Teal);
            foreach (var text in notes) { y -= text == notes[0] ? 14 : 13; cv.Text(text, Left, y, 10); }
        }

        Footer(cv, invoice.Company, bank, seal, footer, M(22, 17), M(18, 15), M(104, 84));

        if (pages.Count > 1)
            for (var i = 0; i < pages.Count; i++) pages[i].RightText($"Page {i + 1} of {pages.Count}", Right, 14, 8, false, PdfStyle.Muted);
        return document.Build();
    }

    /// <summary>One tax summary row for each VAT type on the invoice, in the order the types are offered.</summary>
    private static List<(string Label, decimal Taxable, decimal Vat)> TaxSummary(InvoiceResponse invoice) =>
        invoice.VatTreatment != InvoiceCalculator.Mixed
            ? [(InvoiceVatLabels.For(invoice.VatTreatment).Summary, invoice.SubTotal, invoice.VatTotal)]
            : InvoiceCalculator.Treatments
                .Where(t => invoice.Lines.Any(l => l.VatTreatment == t))
                .Select(t => (InvoiceVatLabels.For(t).Summary, invoice.Lines.Where(l => l.VatTreatment == t).Sum(l => l.Taxable), invoice.Lines.Where(l => l.VatTreatment == t).Sum(l => l.Vat)))
                .ToList();

    /// <summary>Logo and company details on the left, title, number and status on the right. Returns the y of the rule underneath.</summary>
    private static double Header(PdfCanvas cv, InvoiceResponse invoice, byte[]? logo)
    {
        var c = invoice.Company;
        var textLeft = Left;
        if (logo is { Length: > 8 } && (IsPng(logo) || logo[0] == 0xFF))
        {
            cv.Logo(logo, Left, 738, Left + 92, 810);
            textLeft = Left + 104;
        }
        var title = InvoiceVatLabels.For(invoice.VatTreatment).Title.ToUpperInvariant();
        var y = 797.0;
        var nameWidth = Right - cv.Width(title, 20, true) - 12 - textLeft;
        foreach (var line in cv.Wrap(c.CompanyName, nameWidth, 13, true)) { cv.Text(line, textLeft, y, 13, true, PdfStyle.Teal); y -= 16; }
        foreach (var detail in new[] { c.CompanySubtitle, c.Mobile.Length > 0 ? "Mobile: " + c.Mobile : "", c.Email.Length > 0 ? "Email: " + c.Email : "", c.Address1, c.Address2, c.Trn.Length > 0 ? "TRN: " + c.Trn : "" })
        {
            if (string.IsNullOrWhiteSpace(detail)) continue;
            foreach (var line in cv.Wrap(detail, 310, 9)) { cv.Text(line, textLeft, y, 9, false, PdfStyle.Muted); y -= 12.5; }
        }

        cv.RightText(title, Right, 795, 20, true, PdfStyle.Teal);
        cv.RightText(invoice.Number ?? "DRAFT", Right, 776, 12.5, true);
        // Overdue is deliberately not printed: the copy goes to the customer. It still shows inside the app.
        var badge = invoice.Status == "Draft" ? "DRAFT" : invoice.Status == "Cancelled" ? "CANCELLED" : invoice.DisplayStatus switch { "Paid" => "PAID", "PartPaid" => "PART PAID", _ => "" };
        if (badge.Length > 0)
        {
            var width = cv.Width(badge, 8.5, true) + 20;
            cv.Outline(Right - width, 750, width, 17, 0.9, PdfStyle.Amber);
            cv.Text(badge, Right - width + 10, 755.5, 8.5, true, PdfStyle.Amber);
        }
        var rule = Math.Min(738, y - 2);
        PdfLetterhead.Accent(cv, rule);
        return rule;
    }

    /// <summary>The client panel and the reference panel, as tall as the longer of the two needs. Returns their bottom edge.</summary>
    private static double Parties(PdfCanvas cv, InvoiceResponse invoice, bool jobReferences, double top, double minHeight)
    {
        var name = cv.Wrap(invoice.ClientName, 226, 11, true);
        var address = invoice.ClientAddress.Length > 0 ? cv.Wrap(invoice.ClientAddress, 226, 9.5) : [];
        var references = new[]
        {
            ("Invoice date", invoice.InvoiceDate.ToString("dd MMM yyyy", CultureInfo.InvariantCulture)),
            ("Terms", invoice.PaymentTerms),
            ("Due date", invoice.DueDate.ToString("dd MMM yyyy", CultureInfo.InvariantCulture)),
            ("LPO ref", invoice.LpoRef),
            ("PC ref", invoice.PcRef),
            ("Project", invoice.Project),
            ("Scope", invoice.Scope),
        }.Where(r => jobReferences || r.Item1 is "Invoice date" or "Terms" or "Due date")
         .Select(r => (Label: r.Item1, Value: cv.Wrap(r.Item2.Length == 0 ? "-" : r.Item2, 178, 9.5, true))).ToList();

        var leftNeeds = 37 + name.Count * 14 + (invoice.ClientTrn.Length > 0 ? 14 : 0) + address.Count * 13 + 4;
        var rightNeeds = 19 + references.Sum(r => 17 + (r.Value.Count - 1) * 12) - 5;
        var height = Math.Max(minHeight, Math.Max(leftNeeds, rightNeeds));

        cv.Fill(Left, top - height, 250, height, PdfStyle.Panel);
        cv.Fill(Left + 262, top - height, Right - Left - 262, height, PdfStyle.Panel);
        cv.Text("BILL TO", Left + 12, top - 19, 8, true, PdfStyle.Muted);
        var y = top - 37;
        foreach (var line in name) { cv.Text(line, Left + 12, y, 11, true); y -= 14; }
        if (invoice.ClientTrn.Length > 0) { cv.Text("TRN: " + invoice.ClientTrn, Left + 12, y, 9.5); y -= 14; }
        foreach (var line in address) { cv.Text(line, Left + 12, y, 9.5, false, PdfStyle.Muted); y -= 13; }

        var ry = top - 19;
        foreach (var (label, value) in references)
        {
            cv.Text(label, Left + 274, ry, 9, false, PdfStyle.Muted);
            foreach (var line in value) { cv.Text(line, Left + 344, ry, 9.5, true); ry -= 12; }
            ry -= 5;
        }
        return top - height;
    }

    private static List<(string Label, List<string> Value)> BankLines(PdfCanvas cv, InvoiceCompany c) =>
        new[] { ("Bank", c.BankName), ("Account name", c.AccountName), ("Account no.", c.AccountNumber), ("IBAN", c.Iban) }
            .Where(b => b.Item2.Length > 0)
            .Select(b => (b.Item1, cv.Wrap(b.Item2, 260, 9.5, true)))
            .ToList();

    /// <summary>Bank details on the left and the signature block (with the stamp, when one is uploaded) on the right.</summary>
    private static void Footer(PdfCanvas cv, InvoiceCompany c, List<(string Label, List<string> Value)> bank, byte[]? seal,
        double top, double headingGap, double rowGap, double stampBox)
    {
        PdfLetterhead.Accent(cv, top);
        var y = top - headingGap;
        cv.Text("Bank details for payment", Left, y, 10.5, true, PdfStyle.Teal);
        y -= rowGap;
        foreach (var (label, value) in bank)
        {
            cv.Text(label, Left, y, 9, false, PdfStyle.Muted);
            foreach (var line in value) { cv.Text(line, Left + 80, y, 9.5, true); y -= 13.5; }
        }

        const double signatureY = 62;
        if (seal is { Length: > 0 }) DrawStamp(cv, seal, signatureY, stampBox);
        cv.Rule(SignatureLeft, Right, signatureY, 0.6, PdfStyle.Ink);
        cv.Text("Authorized signature", SignatureLeft, signatureY - 12, 9, false, PdfStyle.Muted);
        var nameY = signatureY - 23;
        foreach (var line in cv.Wrap(c.CompanyName, Right - SignatureLeft, 7.8)) { cv.Text(line, SignatureLeft, nameY, 7.8, false, PdfStyle.Muted); nameY -= 10; }
    }

    /// <summary>Draws the stamp centred over the signature line, keeping its shape. Silently skipped when the image cannot be read.</summary>
    private static void DrawStamp(PdfCanvas cv, byte[] seal, double signatureY, double box)
    {
        var size = LetterPdf.ImageSize.Read(seal);
        if (size is null) return;
        var scale = Math.Min(box / size.Value.Width, box / size.Value.Height);
        var w = size.Value.Width * scale;
        var h = size.Value.Height * scale;
        var left = (SignatureLeft + Right) / 2 - w / 2;
        var bottom = signatureY + 4;
        try
        {
            if (size.Value.Jpeg) cv.Jpeg(seal, left, bottom, w, h);
            else cv.Image(seal, left, bottom, left + w, bottom + h);
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or NotSupportedException)
        {
            // An image the PDF writer cannot embed is left off rather than failing the whole invoice.
        }
    }

    private static bool IsPng(byte[] data) => data.Length > 8 && data[0] == 0x89 && data[1] == 0x50 && data[2] == 0x4E && data[3] == 0x47;

    private static string Num(decimal value) => value.ToString("N2", CultureInfo.InvariantCulture);
}
