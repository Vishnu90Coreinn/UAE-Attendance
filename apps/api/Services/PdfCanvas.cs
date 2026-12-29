using HrPayroll.Api.Dtos;
using UglyToad.PdfPig.Core;
using UglyToad.PdfPig.Writer;

namespace HrPayroll.Api.Services;

/// <summary>Drawing helpers for one PDF page: text in the two embedded fonts, rules, and filled or outlined boxes.</summary>
internal sealed class PdfCanvas(
    PdfPageBuilder page, PdfDocumentBuilder.AddedFont regular, PdfDocumentBuilder.AddedFont bold,
    Dictionary<byte[], PdfPageBuilder.AddedImage>? images = null)
{
    /// <summary>Draws a JPEG stretched to the box whose bottom-left corner is (<paramref name="x"/>, <paramref name="y"/>).</summary>
    public void Jpeg(byte[] data, double x, double y, double width, double height) =>
        page.AddJpeg(data, new PdfRectangle(x, y, x + width, y + height));

    public double Width(string text, double size, bool strong = false)
    {
        var flat = PdfText.Flatten(text);
        var font = strong ? bold : regular;
        if (!flat.Any(ArabicText.IsArabic))
            return page.MeasureText(flat, size, new PdfPoint(0, 0), font).Select(l => l.BoundingBox.Right).DefaultIfEmpty(0).Max();
        return Segments(ArabicText.Visual(flat), font).Sum(s => Advance(s.Text, size, s.Font));
    }

    public void Text(string text, double x, double baseline, double size = 8, bool strong = false, PdfStyle.Rgb? color = null)
    {
        page.SetTextAndFillColor(color ?? PdfStyle.Ink);
        var flat = PdfText.Flatten(text);
        var font = strong ? bold : regular;
        if (!flat.Any(ArabicText.IsArabic)) { page.AddText(flat, size, new PdfPoint(x, baseline), font); return; }
        foreach (var segment in Segments(ArabicText.Visual(flat), font))
        {
            page.AddText(segment.Text, size, new PdfPoint(x, baseline), segment.Font);
            x += Advance(segment.Text, size, segment.Font);
        }
    }

    /// <summary>The line cut where the alphabet changes, each piece with the font that has its letters.</summary>
    private static IEnumerable<(string Text, PdfDocumentBuilder.AddedFont Font)> Segments(string visual, PdfDocumentBuilder.AddedFont font)
    {
        var start = 0;
        for (var i = 1; i <= visual.Length; i++)
        {
            if (i < visual.Length && ArabicText.IsArabic(visual[i]) == ArabicText.IsArabic(visual[start])) continue;
            yield return (visual[start..i], ArabicText.IsArabic(visual[start]) ? PdfText.ArabicFor(font) : font);
            start = i;
        }
    }

    private double Advance(string text, double size, PdfDocumentBuilder.AddedFont font) =>
        page.MeasureText(text, size, new PdfPoint(0, 0), font).Select(l => l.EndBaseLine.X).DefaultIfEmpty(0).Last();

    public void RightText(string text, double rightEdge, double baseline, double size = 8, bool strong = false, PdfStyle.Rgb? color = null) =>
        Text(text, rightEdge - Width(text, size, strong), baseline, size, strong, color);

    /// <summary>Breaks text into lines no wider than <paramref name="width"/>; only a single over-wide word is split inside.</summary>
    public List<string> Wrap(string text, double width, double size, bool strong = false)
    {
        var result = new List<string>();
        var current = "";
        foreach (var word in PdfText.Flatten(text).Split(' ', StringSplitOptions.RemoveEmptyEntries))
        {
            var candidate = current.Length == 0 ? word : current + " " + word;
            if (Width(candidate, size, strong) <= width) { current = candidate; continue; }
            if (current.Length > 0) { result.Add(current); current = ""; }
            foreach (var character in word)
            {
                candidate = current + character;
                if (Width(candidate, size, strong) > width && current.Length > 0)
                { result.Add(current); current = character.ToString(); }
                else current = candidate;
            }
        }
        result.Add(current.TrimEnd());
        return result;
    }

    /// <summary>One line of text, cut short with dots when it would be wider than <paramref name="width"/>.</summary>
    public string Fit(string text, double width, double size, bool strong = false)
    {
        var flat = PdfText.Flatten(text);
        if (Width(flat, size, strong) <= width) return flat;
        while (flat.Length > 1 && Width(flat + "...", size, strong) > width) flat = flat[..^1];
        return flat.TrimEnd() + "...";
    }

    public void Fill(double x, double bottom, double width, double height, PdfStyle.Rgb color)
    {
        // The stroke matches the fill so the box has no dark hairline edge.
        page.SetTextAndFillColor(color);
        page.SetStrokeColor(color.R, color.G, color.B);
        page.DrawRectangle(new PdfPoint(x, bottom), width, height, 0, true);
        page.ResetColor();
    }

    public void Outline(double x, double bottom, double width, double height, double lineWidth, PdfStyle.Rgb color)
    {
        page.SetStrokeColor(color.R, color.G, color.B);
        page.DrawRectangle(new PdfPoint(x, bottom), width, height, lineWidth, false);
        page.ResetColor();
    }

    public void Rule(double x1, double x2, double at, double width, PdfStyle.Rgb color)
    {
        page.SetStrokeColor(color.R, color.G, color.B);
        page.DrawLine(new PdfPoint(x1, at), new PdfPoint(x2, at), width);
        page.ResetColor();
    }

    public void VRule(double x, double bottom, double top, double width, PdfStyle.Rgb color)
    {
        page.SetStrokeColor(color.R, color.G, color.B);
        page.DrawLine(new PdfPoint(x, bottom), new PdfPoint(x, top), width);
        page.ResetColor();
    }

    /// <summary>Pages of one document can pass the same <c>images</c> cache so a repeated logo is embedded once.</summary>
    /// <summary>
    /// A PNG or JPEG logo fitted inside the box with its shape kept, against the left edge: the space it takes never
    /// depends on the picture's pixel size. One that cannot be embedded is replaced by the built-in logo.
    /// </summary>
    public void Logo(byte[] data, double left, double bottom, double right, double top)
    {
        if (!TryLogo(data, left, bottom, right, top)) TryLogo(PdfText.Asset("logo.png"), left, bottom, right, top);
    }

    private bool TryLogo(byte[] data, double left, double bottom, double right, double top)
    {
        var size = LetterPdf.ImageSize.Read(data);
        if (size is null) return false;
        var scale = Math.Min((right - left) / size.Value.Width, (top - bottom) / size.Value.Height);
        var w = size.Value.Width * scale;
        var h = size.Value.Height * scale;
        var y = bottom + (top - bottom - h) / 2;
        try
        {
            if (size.Value.Jpeg) Jpeg(data, left, y, w, h);
            else Image(data, left, y, left + w, y + h);
            return true;
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or NotSupportedException)
        {
            return false;
        }
    }

    public void Image(byte[] png, double left, double bottom, double right, double top)
    {
        var box = new PdfRectangle(left, bottom, right, top);
        if (images is null) page.AddPng(png, box);
        else if (images.TryGetValue(png, out var added)) page.AddImage(added, box);
        else images[png] = page.AddPng(png, box);
    }
}

/// <summary>The company letterhead shared by the payroll report and the payslips, so both read as one document family.</summary>
internal static class PdfLetterhead
{
    public const double Left = 36;
    public const double Right = 559;
    private const double TitleSize = 12.5;

    /// <summary>
    /// Logo and company details on the left; document title, subtitle and an optional status badge on the right; an accent
    /// rule underneath. Returns the y position of that rule so the caller can place content below it.
    /// </summary>
    public static double Draw(PdfCanvas cv, byte[] logo, PayrollCompany company, PdfText.LetterheadDetails details,
        string title, string subtitle, string? badge)
    {
        cv.Logo(logo, Left, 767, Left + 62, 808);

        const double textLeft = 112;
        var y = 797.0;
        // Keep the company name clear of the (right-aligned) document title: wrap it in the space the title leaves free.
        // A title too long to sit beside the name (a ledger of a long account name) is itself wrapped.
        const double titleMost = Right - textLeft - 16 - 150;
        var titleLines = cv.Width(title, TitleSize, true) <= titleMost ? [title] : cv.Wrap(title, titleMost, TitleSize, true);
        var drop = (titleLines.Count - 1) * 15.0;
        var nameWidth = Math.Clamp(Right - titleLines.Max(line => cv.Width(line, TitleSize, true)) - 16 - textLeft, 150, 270);
        foreach (var line in cv.Wrap(company.CompanyName, nameWidth, 11.5, true))
        {
            cv.Text(line, textLeft, y, 11.5, true, PdfStyle.Teal);
            y -= 13.5;
        }
        y -= 1;
        var lastBaseline = y + 14.5;
        foreach (var line in new[] { company.Tagline, details.Address1, details.Address2, details.Contact })
        {
            if (string.IsNullOrWhiteSpace(line)) continue;
            cv.Text(cv.Fit(line, 330, 7.6), textLeft, y, 7.6, false, PdfStyle.Muted);
            lastBaseline = y;
            y -= 10.5;
        }

        for (var i = 0; i < titleLines.Count; i++) cv.RightText(titleLines[i], Right, 797 - i * 15, TitleSize, true, PdfStyle.Teal);
        cv.RightText(subtitle, Right, 780 - drop, 9.5, false, PdfStyle.Ink);
        if (badge is not null)
        {
            var color = string.Equals(badge, "FINALISED", StringComparison.OrdinalIgnoreCase) ? PdfStyle.Teal : PdfStyle.Amber;
            var width = cv.Width(badge, 7, true) + 18;
            cv.Outline(Right - width, 758 - drop, width, 14, 0.9, color);
            cv.Text(badge, Right - width + 9, 762.5 - drop, 7, true, color);
        }

        var rule = Math.Min(751 - drop, lastBaseline - 9);
        Accent(cv, rule);
        return rule;
    }

    /// <summary>A hairline across the page with a short thick brand segment at its left end.</summary>
    public static void Accent(PdfCanvas cv, double y)
    {
        cv.Rule(Left, Right, y, 0.6, PdfStyle.Hairline);
        cv.Rule(Left, Left + 64, y, 2.4, PdfStyle.Teal);
    }
}
