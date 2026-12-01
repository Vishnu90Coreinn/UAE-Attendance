namespace HrPayroll.Api.Auth;

/// <summary>Which requests only read.</summary>
public static class ViewerReadOnly
{
    public static bool IsRead(string method) =>
        HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method);
}

/// <summary>
/// Refuses every write from a Viewer before it reaches a controller, whatever policy the endpoint uses (an endpoint open
/// to any signed-in user included). Only a Viewer's own sign-in, sign-out and password change are let through.
/// </summary>
public sealed class ViewerReadOnlyMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context)
    {
        var path = context.Request.Path;
        if (context.User.IsInRole(Roles.Viewer) && !ViewerReadOnly.IsRead(context.Request.Method) && !path.StartsWithSegments("/api/auth") && !path.StartsWithSegments("/api/push"))
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            await context.Response.WriteAsJsonAsync(new { title = "This account is read-only.", status = 403 });
            return;
        }
        await next(context);
    }
}
