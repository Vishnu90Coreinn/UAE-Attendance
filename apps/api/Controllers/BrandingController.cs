using HrPayroll.Api.Auth;
using HrPayroll.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace HrPayroll.Api.Controllers;

/// <summary>The company logo and installation names, readable before sign-in so the sign-in page and browser tab can show it.</summary>
[ApiController]
[Route("api/branding")]
public sealed class BrandingController(CompanyLogo logo, IOptions<InstallationOptions> installation) : ControllerBase
{
    /// <summary>The names and switches of this installation, which the web app needs before anyone signs in.</summary>
    [HttpGet]
    [AllowAnonymous]
    public IActionResult Installation()
    {
        Response.Headers.CacheControl = "no-cache";
        return Ok(installation.Value);
    }

    [HttpGet("logo")]
    [AllowAnonymous]
    public IActionResult Logo()
    {
        var image = logo.Uploaded();
        if (image is null) return Problem(statusCode: 404, title: "No logo has been uploaded.");
        Response.Headers.CacheControl = "no-cache";
        return File(image.Data, image.ContentType);
    }
}
