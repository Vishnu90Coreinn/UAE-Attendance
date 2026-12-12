using HrPayroll.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

/// <summary>The company logo alone, readable before sign-in so the sign-in page and browser tab can show it.</summary>
[ApiController]
[Route("api/branding")]
public sealed class BrandingController(CompanyLogo logo) : ControllerBase
{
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
