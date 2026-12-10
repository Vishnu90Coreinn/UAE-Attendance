using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services;
using UglyToad.PdfPig;

namespace HrPayroll.Api.Tests.Unit;

public sealed class InvoicePdfTests
{
    private const string AccountName = "DE AKS BE FOR GLASS & ALUMINUM INSTALLATION & MAINTENANCE CO. L.L.C S.O.C";

    private static InvoiceResponse Invoice(int lines, string description = "Installation of Sliding Door Shutter", string client = "Advanced Industries",
        string address = "Dubai Silicon Oasis", string notes = "Thank you for your business!")
    {
        var company = new InvoiceCompany("DE AKS BE FOR GLASS & ALUMINUM INSTAL & MAINT CO. L.L.C S.O.C", "Glass & aluminium", "", "+971500000000",
            "Office 48", "Dubai", "", "100000000000003", "Example Bank", AccountName, "0000000000001", "AE000000000000000000001", false);
        var date = new DateOnly(2026, 1, 4);
        return new InvoiceResponse(1, "INV-00002", "Issued", "Overdue", true, 1, client, "100000000000004", address, date, date, "Due on Receipt",
            "PO-1", "Project", "Scope", notes,
            Enumerable.Range(1, lines).Select(n => new InvoiceLineResponse(n, $"{description} L{n}.", 1, 100, 100, 5, 105)).ToList(), [],
            100 * lines, 5 * lines, 105 * lines, 0, 105 * lines, "UAE Dirham", company, "", null, null, null, null);
    }

    private static List<string> Pages(InvoiceResponse invoice)
    {
        using var pdf = PdfDocument.Open(new InvoicePdf().Generate(invoice, null));
        // No text may run off the sheet.
        Assert.All(pdf.GetPages().SelectMany(p => p.Letters), l => Assert.InRange(l.StartBaseLine.Y, 10, 842));
        return pdf.GetPages().Select(p => p.Text).ToList();
    }

    [Theory]
    [InlineData(1)]
    [InlineData(3)]
    [InlineData(8)]
    public void ShortInvoices_StayOnOnePage(int lines)
    {
        var page = Assert.Single(Pages(Invoice(lines)));
        Assert.Contains($"L{lines}.", page);
        Assert.Contains("Bank details for payment", page);
    }

    [Fact]
    public void Overdue_IsNotPrinted_AndTheAccountNameIsNotCutShort()
    {
        var page = Assert.Single(Pages(Invoice(1)));
        Assert.DoesNotContain("OVERDUE", page, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("...", page);
        Assert.Contains("S.O.C", page[page.IndexOf("Account name", StringComparison.Ordinal)..page.IndexOf("Account no.", StringComparison.Ordinal)]);
    }

    [Theory]
    [InlineData(9)]
    [InlineData(12)]
    [InlineData(25)]
    [InlineData(100)]
    public void LongInvoices_PrintEveryLine_AndTheFooterOnceOnTheLastPage(int lines)
    {
        var pages = Pages(Invoice(lines));
        var all = string.Concat(pages);
        for (var n = 1; n <= lines; n++) Assert.Contains($"L{n}.", all);
        Assert.Contains("Bank details for payment", pages[^1]);
        Assert.Contains("Sub total", pages[^1]);
        Assert.All(pages.SkipLast(1), p => Assert.DoesNotContain("Bank details for payment", p));
        // The totals never sit on a page without a line.
        Assert.Contains($"L{lines}.", pages[^1]);
        if (pages.Count > 1)
            for (var i = 0; i < pages.Count; i++) Assert.Contains($"Page {i + 1} of {pages.Count}", pages[i]);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(5)]
    public void TheLongestAllowedText_StillFits(int lines)
    {
        var words = (int length) => string.Concat(Enumerable.Repeat("glazing ", length / 8));
        var all = string.Concat(Pages(Invoice(lines, words(490), words(120), words(250), words(300))));
        Assert.Contains($"L{lines}.", all);
        Assert.Contains("Authorized signature", all);
    }
}
