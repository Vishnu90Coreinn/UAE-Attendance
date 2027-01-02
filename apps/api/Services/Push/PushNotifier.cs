using HrPayroll.Api.Auth;
using System.Text.Json;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using WebPush;

namespace HrPayroll.Api.Services.Push;

/// <summary>Web push settings. The VAPID key pair comes from the environment (<c>Push__PublicKey</c>, <c>Push__PrivateKey</c>, <c>Push__Subject</c>); without them push is switched off.</summary>
public sealed class PushOptions
{
    public const string SectionName = "Push";
    public string PublicKey { get; set; } = "";
    public string PrivateKey { get; set; } = "";
    /// <summary>A mailto: or https: contact the push services can reach, for example mailto:it@company.com.</summary>
    public string Subject { get; set; } = "";
    public bool IsConfigured => PublicKey.Length > 0 && PrivateKey.Length > 0 && Subject.Length > 0;
}

public sealed record PushMessage(string Title, string Body, string Url);

/// <summary>Delivers one message to one device. Implementations never throw.</summary>
public interface IPushSender
{
    bool IsConfigured { get; }
    void Send(PushDevice device, PushMessage message);
    /// <summary>Delivers and waits for the push service's answer: null when it accepted the message, else why it did not.</summary>
    Task<string?> TrySendAsync(PushDevice device, PushMessage message, CancellationToken ct = default);
}

/// <summary>Sends through the browser vendors' push services. Delivery is fire-and-forget so a slow push service never delays a request.</summary>
public sealed class WebPushSender(IOptions<PushOptions> options, IServiceScopeFactory scopes, ILogger<WebPushSender> logger) : IPushSender
{
    private static readonly WebPushClient Client = new();
    public bool IsConfigured => options.Value.IsConfigured;

    public void Send(PushDevice device, PushMessage message)
    {
        if (!IsConfigured) return;
        _ = Task.Run(() => TrySendAsync(device, message));
    }

    public async Task<string?> TrySendAsync(PushDevice device, PushMessage message, CancellationToken ct = default)
    {
        if (!IsConfigured) return "Notifications are not set up on the server.";
        var settings = options.Value;
        var payload = JsonSerializer.Serialize(new { title = message.Title, body = message.Body, url = message.Url });
        var endpoint = device.Endpoint;
        try
        {
            var subscription = new WebPush.PushSubscription(endpoint, device.P256dh, device.Auth);
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(15));
            // Without "high", Android holds the message while the phone is idle, and an approval request waits with it.
            var send = new Dictionary<string, object>
            {
                ["vapidDetails"] = new VapidDetails(settings.Subject, settings.PublicKey, settings.PrivateKey),
                ["headers"] = new Dictionary<string, object> { ["Urgency"] = "high" },
            };
            await Client.SendNotificationAsync(subscription, payload, send, timeout.Token);
            return null;
        }
        catch (WebPushException ex) when (ex.StatusCode is System.Net.HttpStatusCode.Gone or System.Net.HttpStatusCode.NotFound)
        {
            // The phone uninstalled the app or revoked permission: forget the subscription.
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.PushDevices.Where(d => d.Endpoint == endpoint).ExecuteDeleteAsync(CancellationToken.None);
            return "This phone's registration has expired. Turn notifications off and on again.";
        }
        catch (WebPushException ex)
        {
            logger.LogWarning(ex, "Push delivery failed.");
            // The push service usually says why in the body, for example {"reason":"BadJwtToken"}.
            var reason = ex.HttpResponseMessage is { } response ? (await response.Content.ReadAsStringAsync(CancellationToken.None)).Trim() : "";
            return $"The phone's push service refused it ({(int)ex.StatusCode}{(reason.Length > 0 ? ": " + reason[..Math.Min(reason.Length, 200)] : "")}).";
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Push delivery failed.");
            return "The server could not reach the phone's push service.";
        }
    }
}

/// <summary>Works out who should hear about an event, by user type or by person, and hands the message to the sender.</summary>
public interface IPushNotifier
{
    /// <summary>
    /// Tells everyone whose role holds <paramref name="key"/>, and the Administrator, who holds every key. With
    /// <paramref name="unlessHolding"/>, roles that also hold that key are left out (the Administrator is still told).
    /// </summary>
    Task NotifyPermissionAsync(string key, PushMessage message, int? exceptUserId = null, CancellationToken ct = default, string? unlessHolding = null);
    Task NotifyUserAsync(int userId, PushMessage message, CancellationToken ct = default);
    Task NotifyUsernameAsync(string username, PushMessage message, CancellationToken ct = default);
}

public sealed class PushNotifier(AppDbContext db, IPushSender sender, ILogger<PushNotifier> logger) : IPushNotifier
{
    public async Task NotifyPermissionAsync(string key, PushMessage message, int? exceptUserId = null, CancellationToken ct = default, string? unlessHolding = null)
    {
        if (!sender.IsConfigured) return;
        var roles = db.Roles.Where(r => r.Permissions.Any(p => p.PermissionKey == key)
            && (unlessHolding == null || !r.Permissions.Any(p => p.PermissionKey == unlessHolding)));
        await DeliverAsync(db.PushDevices.Where(d => d.User.IsActive && d.UserId != exceptUserId
            && (d.User.Role == Roles.Administrator || roles.Any(r => r.Name == d.User.Role))), message, ct);
    }

    public async Task NotifyUserAsync(int userId, PushMessage message, CancellationToken ct = default)
    {
        if (!sender.IsConfigured) return;
        await DeliverAsync(db.PushDevices.Where(d => d.UserId == userId && d.User.IsActive), message, ct);
    }

    public async Task NotifyUsernameAsync(string username, PushMessage message, CancellationToken ct = default)
    {
        if (!sender.IsConfigured) return;
        await DeliverAsync(db.PushDevices.Where(d => d.User.Username == username && d.User.IsActive), message, ct);
    }

    private async Task DeliverAsync(IQueryable<PushDevice> devices, PushMessage message, CancellationToken ct)
    {
        try
        {
            foreach (var device in await devices.AsNoTracking().ToListAsync(ct)) sender.Send(device, message);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // A notification must never fail the action that caused it.
            logger.LogWarning(ex, "Could not queue push notifications.");
        }
    }
}
