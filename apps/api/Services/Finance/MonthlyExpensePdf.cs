using HrPayroll.Api.Dtos;
using UglyToad.PdfPig.Content;
using UglyToad.PdfPig.Writer;

namespace HrPayroll.Api.Services.Finance;

/// <summary>The monthly expense sheet the partners receive: each heading and its amount, the total, then the breakdowns.</summary>
public sealed class MonthlyExpensePdf(IConfiguration? configuration = null, CompanyLogo? companyLogo = null)
{
    private const double Left = PdfLetterhead.Left;
    private const double Right = PdfLetterhead.Right;
    private const double Floor = 56;

    public byte[] Generate(MonthlyExpenseResponse sheet, PayrollCompany company)
    {
        foreach (var line in sheet.Lines)
        {
            PdfText.EnsurePrintable(line.Name ?? "");
            PdfText.EnsurePrintable(line.Note ?? "");
            foreach (var item in line.Items ?? [])
            {
                PdfText.EnsurePrintable(item.Name ?? "");
                PdfText.EnsurePrintable(item.Reference ?? "");
            }
        }

        using var document = new PdfDocumentBuilder();
        var regular = document.AddTrueTypeFont(PdfText.Font("Regular"));
        var bold = document.AddTrueTypeFont(PdfText.Font("Bold"));
        PdfText.WithArabic(document, regular, bold);
        var logo = CompanyLogo.ForPdf(companyLogo);
        var details = PdfText.Letterhead(configuration, company.ContactEmail);
        PdfCanvas cv = null!;
        double y = 0;

        void NewPage(bool first)
        {
            cv = new PdfCanvas(document.AddPage(PageSize.A4), regular, bold);
            y = first
                ? PdfLetterhead.Draw(cv, logo, company, details, "MONTHLY EXPENSE", sheet.Label, sheet.Saved ? null : "NOT SAVED") - 24
                : 800;
        }

        void Heading(params (string Text, double X, bool Right)[] cells)
        {
            const double height = 22;
            cv.Fill(Left, y - height, Right - Left, height, PdfStyle.Panel);
            foreach (var (text, x, right) in cells)
            {
                if (right) cv.RightText(text, x, y - 14, 8, true);
                else cv.Text(text, x, y - 14, 8, true);
            }

            y -= height;
            cv.Rule(Left, Right, y, 1.2, PdfStyle.Teal);
        }

        void Room(double needed, Action heading)
        {
            if (y - needed >= Floor) return;
            NewPage(false);
            heading();
        }

        NewPage(true);
        void MainHeading() => Heading(("ITEM", Left + 8, false), ("AMOUNT (AED)", Right - 8, true));
        MainHeading();
        foreach (var line in sheet.Lines)
        {
            var name = cv.Wrap(line.Name ?? "", 340, 10, true);
            var note = string.IsNullOrWhiteSpace(line.Note) ? [] : cv.Wrap(line.Note, 340, 8);
            var height = name.Count * 13 + note.Count * 11 + 11;
            Room(height, MainHeading);
            var baseline = y - 15;
            cv.RightText(line.Amount == 0 ? "-" : PdfText.Number(line.Amount), Right - 8, baseline, 10);
            foreach (var part in name) { cv.Text(part, Left + 8, baseline, 10, true); baseline -= 13; }
            foreach (var part in note) { cv.Text(part, Left + 8, baseline + 1, 8, false, PdfStyle.Muted); baseline -= 11; }
            y -= height;
            cv.Rule(Left, Right, y, 0.5, PdfStyle.Hairline);
        }

        Room(30, MainHeading);
        cv.Fill(Left, y - 30, Right - Left, 30, PdfStyle.Panel);
        cv.Text("TOTAL EXPENSE", Left + 8, y - 20, 11.5, true);
        cv.RightText("AED " + PdfText.Number(sheet.Total), Right - 8, y - 20, 12.5, true, PdfStyle.Teal);
        y -= 30;
        cv.Rule(Left, Right, y, 1.2, PdfStyle.Teal);

        foreach (var line in sheet.Lines.Where(l => l.Items is { Count: > 0 }))
        {
            void ItemHeading() => Heading(("NAME", Left + 8, false), ("NUMBER / DETAIL", 300, false), ("AMOUNT (AED)", Right - 8, true));
            void Title()
            {
                y -= 26;
                cv.Text(cv.Fit(line.Name!.ToUpperInvariant() + " - " + sheet.Label, Right - Left, 10, true), Left, y + 6, 10, true, PdfStyle.Teal);
                ItemHeading();
            }

            if (y - 90 < Floor) NewPage(false);
            Title();
            foreach (var item in line.Items!)
            {
                Room(18, ItemHeading);
                cv.Text(cv.Fit(item.Name ?? "", 250, 9), Left + 8, y - 12, 9);
                cv.Text(cv.Fit(item.Reference ?? "", 140, 9), 300, y - 12, 9);
                cv.RightText(PdfText.Number(item.Amount), Right - 8, y - 12, 9);
                y -= 18;
                cv.Rule(Left, Right, y, 0.5, PdfStyle.Hairline);
            }

            Room(20, ItemHeading);
            cv.Text("Total", Left + 8, y - 13, 9, true);
            cv.RightText(PdfText.Number(line.Amount), Right - 8, y - 13, 9, true);
            y -= 20;
        }

        return document.Build();
    }
}
