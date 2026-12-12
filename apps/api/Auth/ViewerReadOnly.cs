namespace HrPayroll.Api.Auth;

/// <summary>
/// Refuses every write from an account whose role is read-only (the Partner, and any role an Administrator marks so)
/// before it reaches a controller, whatever the endpoint asks for, self-service included. Only the account's own sign-in,
/// sign-out, password change and phone notifications are let through.
/// </summary>
public sealed class ReadOnlyAccountMiddleware(RequestDelegate next)
{
    private static bool IsRead(string method) => HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method);

    public async Task InvokeAsync(HttpContext context)
    {
        var path = context.Request.Path;
        if (context.User.IsReadOnlyAccount() && !IsRead(context.Request.Method) && !path.StartsWithSegments("/api/auth") && !path.StartsWithSegments("/api/push"))
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            await context.Response.WriteAsJsonAsync(new { title = "This account is read-only.", status = 403 });
            return;
        }
        await next(context);
    }
}
