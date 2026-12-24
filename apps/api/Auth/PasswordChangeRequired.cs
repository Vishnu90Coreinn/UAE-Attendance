namespace HrPayroll.Api.Auth;

/// <summary>
/// An account that has been asked to change its password may only sign in, read who it is and set the new password.
/// Every other API call is refused before it reaches a controller, so a sign-in made before the request is held too.
/// </summary>
public sealed class PasswordChangeRequiredMiddleware(RequestDelegate next)
{
    public const string ClaimType = "must_change_password";
    public const string Message = "Change your password to continue.";

    public async Task InvokeAsync(HttpContext context)
    {
        var path = context.Request.Path;
        if (context.User.HasClaim(c => c.Type == ClaimType)
            && path.StartsWithSegments("/api")
            && !path.StartsWithSegments("/api/auth")
            && !path.StartsWithSegments("/api/health"))
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            await context.Response.WriteAsJsonAsync(new { title = Message, status = 403 });
            return;
        }

        await next(context);
    }
}
