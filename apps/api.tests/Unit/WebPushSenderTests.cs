using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Services.Push;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace HrPayroll.Api.Tests.Unit;

public class WebPushSenderTests
{
    private static string Base64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    [Fact]
    public async Task AMessageIsSentSignedAndAtHighUrgency()
    {
        var port = FreePort();
        using var pushService = new HttpListener();
        pushService.Prefixes.Add($"http://127.0.0.1:{port}/");
        pushService.Start();

        var server = WebPush.VapidHelper.GenerateVapidKeys();
        using var phone = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        var point = phone.ExportParameters(false).Q;
        var device = new PushDevice
        {
            Endpoint = $"http://127.0.0.1:{port}/device", P256dh = Base64Url([4, .. point.X!, .. point.Y!]), Auth = Base64Url(RandomNumberGenerator.GetBytes(16)),
        };
        var options = Options.Create(new PushOptions { PublicKey = server.PublicKey, PrivateKey = server.PrivateKey, Subject = "mailto:test@example.com" });
        var sender = new WebPushSender(options, null!, NullLogger<WebPushSender>.Instance);

        var sending = sender.TrySendAsync(device, new("Title", "Body", "/"));
        var received = await pushService.GetContextAsync().WaitAsync(TimeSpan.FromSeconds(10));
        var urgency = received.Request.Headers["Urgency"];
        var authorization = received.Request.Headers["Authorization"];
        received.Response.StatusCode = 201;
        received.Response.Close();

        Assert.Null(await sending);
        Assert.Equal("high", urgency);
        Assert.False(string.IsNullOrEmpty(authorization));
    }

    private static int FreePort()
    {
        var socket = new TcpListener(IPAddress.Loopback, 0);
        socket.Start();
        var port = ((IPEndPoint)socket.LocalEndpoint).Port;
        socket.Stop();
        return port;
    }
}
