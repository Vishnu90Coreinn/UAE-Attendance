using HrPayroll.Api.Middleware;

namespace HrPayroll.Api.Data.Audit;

/// <summary>Who is making the current change, and from where.</summary>
public sealed record AuditActor(string? Username, int? UserId, string? IpAddress, string? CorrelationId, string? UserAgent, string? Role)
{
    public static AuditActor From(HttpContext? http) => http is null
        ? new("system", null, null, null, null, null)
        : new(http.User.Identity?.Name,
            int.TryParse(http.User.FindFirst("sub")?.Value, out var id) ? id : null,
            http.Connection.RemoteIpAddress?.ToString(),
            http.Items[CorrelationIdMiddleware.HeaderName] as string,
            Short(http.Request.Headers.UserAgent.ToString()),
            http.User.FindFirst(System.Security.Claims.ClaimTypes.Role)?.Value);

    private static string? Short(string agent) => agent.Length == 0 ? null : agent.Length <= 300 ? agent : agent[..300];
}

public interface IAuditContext
{
    AuditActor Current { get; }
}

public sealed class HttpAuditContext(IHttpContextAccessor accessor) : IAuditContext
{
    public AuditActor Current => AuditActor.From(accessor.HttpContext);
}
