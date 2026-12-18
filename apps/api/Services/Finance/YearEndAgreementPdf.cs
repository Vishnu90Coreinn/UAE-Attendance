using System.Globalization;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services.Staff;
using UglyToad.PdfPig.Content;
using UglyToad.PdfPig.Writer;

namespace HrPayroll.Api.Services.Finance;

/// <summary>
/// The partners' mutual release and discharge agreement for one financial year, as A4 pages: the clauses, the year's figures, who has
/// approved and when, and a signature block for each partner so it can also be signed on paper. Latin text only, like the other PDFs.
/// </summary>
public sealed class YearEndAgreementPdf
{
    private const double Left = 56;
    private const double Right = 539;
    private const double Top = 790;
    private const double Bottom = 64;

    private static readonly (string Title, string Text)[] Clauses =
    [
        ("Review and Approval of Accounts", "All partners confirm that they have been given the opportunity to review and examine the company's accounting records, financial statements, supporting documents, and financial transactions relating to the above-mentioned financial period."),
        ("Acknowledgment and Acceptance", "Each partner acknowledges and accepts the financial records and accounts of the said period and confirms that, to the best of their knowledge, there are no outstanding objections or disputes concerning the reviewed accounts."),
        ("Mutual Release and Discharge", "Each partner hereby irrevocably releases and discharges the other partner(s) from any and all financial claims, demands, liabilities, obligations, or disputes arising from or relating to the management and financial affairs of the company during the above-mentioned financial period, to the extent disclosed in and covered by the reviewed and approved accounts."),
        ("No Future Financial Claims", "Subject to the terms of this Agreement, no partner shall have the right to raise any future financial claims or demands against another partner in respect of the approved financial period."),
        ("Undisclosed Liabilities and Legal Exceptions", "This Agreement shall not waive or release any liability arising from fraud, deliberate concealment, misrepresentation, undisclosed debts, or obligations that were not reasonably identifiable during the review process, nor shall it affect the rights of third parties or the rights of competent authorities."),
        ("Final and Binding Agreement", "The partners confirm that this Agreement has been entered into voluntarily, with full understanding of its contents and legal implications, and shall constitute their mutual acknowledgment and settlement of the financial affairs relating to the specified period, subject to applicable laws and regulations of the United Arab Emirates."),
    ];

    public const string ConfirmationText =
        "By signing this Agreement and approving the reviewed financial statements and accounting records, each partner expressly confirms their acceptance and consent to the full financial clearance and discharge of all other partners in respect of the company's financial and administrative affairs during the specified financial period. Such approval shall constitute a clear and binding acknowledgment that the signing partner has no further claims, objections, or demands against the other partners concerning the approved period, subject to the exceptions and applicable laws stated in this Agreement.";

    private static string Money(decimal value) => value.ToString("N2", CultureInfo.InvariantCulture);
    private static string Day(DateOnly d) => d.ToString("d MMMM yyyy", CultureInfo.InvariantCulture);

    /// <summary>Draws a PNG or JPEG inside the box, keeping its shape and sitting on its bottom edge. A picture that cannot be read is left out.</summary>
    private static void Place(PdfCanvas cv, byte[] data, double x, double bottom, double maxWidth, double maxHeight)
    {
        var size = LetterPdf.ImageSize.Read(data);
        if (size is null) return;
        var scale = Math.Min(maxWidth / size.Value.Width, maxHeight / size.Value.Height);
        var w = size.Value.Width * scale;
        var h = size.Value.Height * scale;
        try
        {
            if (size.Value.Jpeg) cv.Jpeg(data, x, bottom, w, h);
            else cv.Image(data, x, bottom, x + w, bottom + h);
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or NotSupportedException)
        {
            // An artwork file the PDF cannot embed is left out rather than stopping the agreement.
        }
    }

    public byte[] Generate(FinYearAgreement a)
    {
        foreach (var text in new[] { a.CompanyName, a.TradeLicense, a.SignerName, a.SignerTitle }.Concat(a.PartnerIds?.Values ?? []).Concat(a.Partners.Select(p => p.Name)).Concat(a.Partners.Select(p => p.RecordedBy ?? "")).Concat(a.Partners.Select(p => p.Note ?? "")))
            PdfText.EnsurePrintable(text);
        try
        {
            using var document = new PdfDocumentBuilder();
            var regular = document.AddTrueTypeFont(PdfText.Font("Regular"));
            var bold = document.AddTrueTypeFont(PdfText.Font("Bold"));
            PdfCanvas cv = null!;
            var y = Top;
            void NewPage()
            {
                cv = new PdfCanvas(document.AddPage(PageSize.A4), regular, bold);
                y = Top;
            }
            void Need(double height)
            {
                if (y - height < Bottom) NewPage();
            }
            void Para(string text, double size = 10, bool strong = false, double gap = 6, double indent = 0)
            {
                foreach (var line in cv.Wrap(text, Right - Left - indent, size, strong))
                {
                    Need(size + 5);
                    cv.Text(line, Left + indent, y, size, strong);
                    y -= size + 4.5;
                }
                y -= gap;
            }

            NewPage();
            foreach (var line in cv.Wrap("PARTNERS' MUTUAL RELEASE, FINANCIAL SETTLEMENT AND DISCHARGE AGREEMENT", Right - Left, 14, true))
            {
                cv.Text(line, (Left + Right - cv.Width(line, 14, true)) / 2, y, 14, true, PdfStyle.Teal);
                y -= 19;
            }
            cv.Rule(Left, Right, y + 4, 1.2, PdfStyle.Amber);
            y -= 14;

            Para($"This Agreement is made on {Day(a.IssuedOn)}, by and between the undersigned partners of:");
            Para($"Company Name: {(a.CompanyName.Length > 0 ? a.CompanyName : "______________________________")}", 10, true, 2);
            Para($"Trade License No.: {(a.TradeLicense.Length > 0 ? a.TradeLicense : "______________________________")}", 10, false, 10);
            Para("WHEREAS:", 10, true, 3);
            Para($"The partners have mutually agreed to review, examine, and approve the company's financial records, accounting books, financial statements, bank transactions, income, expenses, liabilities, and all related financial documents concerning the previous financial period ending on {Day(a.ClosingDate)} (the financial year {a.Year}).", 10, false, 8);
            Para("NOW, THEREFORE, THE PARTNERS HEREBY AGREE AND DECLARE AS FOLLOWS:", 10, true, 6);
            for (var i = 0; i < Clauses.Length; i++)
            {
                Need(44);
                Para($"{i + 1}. {Clauses[i].Title}", 10, true, 1);
                Para(Clauses[i].Text, 10, false, 6, 14);
            }
            Para("Confirmation by approval", 10, true, 1);
            Para(ConfirmationText, 10, false, 10, 14);

            // The year's figures as the partners were shown them.
            Need(96);
            cv.Rule(Left, Right, y + 6, 0.5, PdfStyle.Hairline);
            y -= 10;
            Para($"Financial year {a.Year}: figures approved", 11, true, 2);
            if (a.Revenue is { } revenue && a.Expenses is { } expenses)
            {
                foreach (var (label, value) in new[] { ("Income", revenue), ("Expenses", expenses), (revenue - expenses >= 0 ? "Profit for the year" : "Loss for the year", Math.Abs(revenue - expenses)) })
                {
                    Need(16);
                    cv.Text(label, Left + 14, y, 10);
                    cv.RightText("AED " + Money(value), Right - 14, y, 10, label.EndsWith("year", StringComparison.Ordinal));
                    y -= 15;
                }
            }
            else Para("The figures are fixed when the year is sent to the partners for approval.", 9.5, false, 4, 14);
            y -= 8;

            // Who has approved.
            Need(30 + 18 * a.Partners.Count);
            Para("Approval by the partners", 11, true, 2);
            cv.Fill(Left, y - 5, Right - Left, 17, PdfStyle.Panel);
            cv.Text("Partner", Left + 6, y, 8.5, true);
            cv.Text("Status", 270, y, 8.5, true);
            cv.Text("How", 350, y, 8.5, true);
            cv.Text("When", 430, y, 8.5, true);
            y -= 18;
            foreach (var p in a.Partners)
            {
                Need(18);
                cv.Text(cv.Fit(p.Name, 205, 9.5), Left + 6, y, 9.5);
                cv.Text(p.Status == "Approved" ? "Approved" : "Waiting", 270, y, 9.5, p.Status == "Approved", p.Status == "Approved" ? PdfStyle.Teal : PdfStyle.Amber);
                cv.Text(p.Method == "App" ? "In the app" : p.Method == "Paper" ? "Signed paper" : "", 350, y, 9.5);
                cv.Text(p.ApprovedUtc is { } at ? at.ToString("d MMM yyyy HH:mm", CultureInfo.InvariantCulture) + " UTC" : "", 430, y, 8.5);
                y -= 15;
                cv.Rule(Left, Right, y + 9, 0.3, PdfStyle.Hairline);
            }
            y -= 14;

            // A signature block for each partner, so the page can also be signed on paper.
            Need(40);
            Para("PARTNERS' DETAILS AND SIGNATURES", 11, true, 4);
            var n = 1;
            foreach (var p in a.Partners)
            {
                Need(104);
                Para($"Partner {n++}: {p.Name}", 10, true, 6);
                foreach (var label in new[] { "Emirates ID / Passport No.:", "Signature:", "Date:" })
                {
                    Need(20);
                    cv.Text(label, Left, y, 9.5);
                    // The date is the day the partner approved (Dubai time); the signature itself stays for the pen.
                    if (label == "Signature:" && a.PartnerSignatures?.GetValueOrDefault(p.PartnerId) is { Length: > 0 } drawn)
                        Place(cv, drawn, Left + 154, y + 1, 150, 24);
                    if (label == "Date:" && p.ApprovedUtc is { } approved)
                        cv.Text(Day(DateOnly.FromDateTime(StaffTime.ToLocal(approved))), Left + 154, y, 9.5);
                    // The number is printed when it is on file; the line stays for a partner to write it in otherwise.
                    if (label.StartsWith("Emirates", StringComparison.Ordinal) && a.PartnerIds?.GetValueOrDefault(p.PartnerId) is { Length: > 0 } id)
                        cv.Text(cv.Fit(id, 226, 9.5), Left + 154, y, 9.5);
                    cv.Rule(Left + 150, Left + 380, y - 2, 0.5, PdfStyle.Ink);
                    y -= 22;
                }
                y -= 6;
            }

            Need(210);
            cv.Rule(Left, Right, y + 6, 0.5, PdfStyle.Hairline);
            y -= 10;
            Para("FOR AND ON BEHALF OF THE COMPANY", 10, true, 4);
            Para($"Company Name: {a.CompanyName}", 10, false, 6);

            // The authorised signatory: their picture signature sits on the line when one is uploaded, with the name and title under it.
            y -= 36;
            cv.Text("Authorized Signatory:", Left, y, 9.5);
            if (a.Signature is { Length: > 0 }) Place(cv, a.Signature, Left + 154, y + 1, 150, 38);
            cv.Rule(Left + 150, Left + 380, y - 2, 0.5, PdfStyle.Ink);
            if (a.SignerName.Length > 0) cv.Text(cv.Fit(a.SignerName, 226, 9.5, true), Left + 154, y - 14, 9.5, true);
            if (a.SignerTitle.Length > 0) cv.Text(cv.Fit(a.SignerTitle, 226, 8.5), Left + 154, y - 25, 8.5, false, PdfStyle.Muted);
            y -= 52;

            // The company stamp: the seal from the company settings, or an empty space for the stamp.
            y -= 64;
            cv.Text("Company Stamp:", Left, y + 28, 9.5);
            if (a.Seal is { Length: > 0 }) Place(cv, a.Seal, Left + 154, y, 110, 64);
            cv.Rule(Left + 150, Left + 380, y - 2, 0.5, PdfStyle.Ink);
            y -= 16;
            return document.Build();
        }
        catch (InvalidOperationException ex) when (ex.Message.StartsWith("The font does not contain a character:", StringComparison.Ordinal))
        {
            throw new PdfTextNotSupportedException(ex);
        }
    }
}
