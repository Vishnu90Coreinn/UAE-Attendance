using System.Text.Json;
using UglyToad.PdfPig;
var root = Path.GetFullPath("docs/product-audit/evidence");
var permitted = new[]{"execution-worker-profile.pdf","execution-finalized-payroll.pdf","execution-issued-invoice.pdf","execution-office-payroll.pdf","execution-approved-certificate.pdf"};
var results = new List<object>();
foreach (var name in permitted)
{
    var full = Path.GetFullPath(Path.Combine(root,name));
    if (!full.StartsWith(root+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("Audit path guard.");
    if (!File.Exists(full)) continue;
    using var pdf = PdfDocument.Open(full);
    results.Add(new { file=name, pages=pdf.NumberOfPages, text=string.Join("\n",pdf.GetPages().Select(p=>p.Text)), layoutVerified=false });
}
Console.WriteLine(JsonSerializer.Serialize(results,new JsonSerializerOptions{WriteIndented=true}));
