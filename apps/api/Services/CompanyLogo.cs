using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services;

/// <summary>The logo uploaded under company documents, for every place that shows one.</summary>
public sealed class CompanyLogo(IServiceScopeFactory scopes)
{
    public DocumentImage? Uploaded()
    {
        using var scope = scopes.CreateScope();
        var row = scope.ServiceProvider.GetRequiredService<AppDbContext>().DocumentSettings.AsNoTracking()
            .Where(s => s.Id == DocumentSettings.SingletonId)
            .Select(s => new { s.Logo, s.LogoContentType }).SingleOrDefault();
        return row?.Logo is { Length: > 0 } data && row.LogoContentType is { } type ? new DocumentImage(data, type) : null;
    }

    /// <summary>The uploaded logo, or the one built into the application while none is uploaded.</summary>
    public static byte[] ForPdf(CompanyLogo? source) => source?.Uploaded()?.Data ?? PdfText.Asset("logo.png");
}
