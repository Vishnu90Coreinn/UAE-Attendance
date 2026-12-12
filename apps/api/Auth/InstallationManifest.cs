using System.Text.Json.Nodes;
using Microsoft.Extensions.Options;

namespace HrPayroll.Api.Auth;

/// <summary>Serves the web manifest and app icons that belong to this installation.</summary>
public static class InstallationManifest
{
    /// <summary>Points a request for an app icon at the installation's own set.</summary>
    public static void UseIconSet(HttpContext context)
    {
        var set = context.RequestServices.GetRequiredService<IOptions<InstallationOptions>>().Value.IconSet;
        if (set.Length > 0 && set.All(char.IsAsciiLetterOrDigit) && context.Request.Path.StartsWithSegments("/icons", out var file)
            && file.Value!.IndexOf('/', 1) < 0)
            context.Request.Path = $"/icons/{set}{file}";
    }

    public static async Task WriteAsync(HttpContext context, string webRoot)
    {
        var installation = context.RequestServices.GetRequiredService<IOptions<InstallationOptions>>().Value;
        var manifest = JsonNode.Parse(await File.ReadAllTextAsync(Path.Combine(webRoot, "manifest.webmanifest"), context.RequestAborted))!;
        manifest["name"] = installation.AppName;
        manifest["short_name"] = installation.AppName;
        manifest["description"] = installation.Name;
        context.Response.Headers.CacheControl = "no-cache";
        context.Response.ContentType = "application/manifest+json";
        await context.Response.WriteAsync(manifest.ToJsonString(), context.RequestAborted);
    }
}
