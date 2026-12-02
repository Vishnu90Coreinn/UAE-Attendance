using HrPayroll.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace HrPayroll.Api.Data.Audit;

/// <summary>
/// Records who downloaded which file. Applies to every response that is a named file, so a new export is covered without
/// anyone remembering to; pictures shown on screen have no file name and are not recorded.
/// </summary>
public sealed class DownloadAuditFilter(AppDbContext db, IAuditLogger audit) : IAsyncResultFilter
{
    public async Task OnResultExecutionAsync(ResultExecutingContext context, ResultExecutionDelegate next)
    {
        // Saved before the file is sent: if it cannot be recorded, it is not handed out.
        if (context.Result is FileResult { FileDownloadName: { Length: > 0 } name })
        {
            var request = context.HttpContext.Request;
            audit.Write("FileDownloaded", details: new { file = name, path = request.Path.Value + request.QueryString.Value });
            await db.SaveChangesAsync(context.HttpContext.RequestAborted);
        }

        await next();
    }
}
