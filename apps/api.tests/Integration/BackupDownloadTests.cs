using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>The files go in a folder of their own, not the site's.</summary>
public sealed class BackupFixture : ApiFixture
{
    protected override bool HandleCookies => false;
    public string Folder { get; } = Path.Combine(Path.GetTempPath(), $"backups-{Guid.NewGuid():N}");
    protected override IReadOnlyDictionary<string, string?> ExtraConfig => new Dictionary<string, string?> { ["Backups:Path"] = Folder };
}

/// <summary>Backups: Administrators and Managers only, fetched through a short-lived cookie, resumable, and never outside the folder.</summary>
public class BackupDownloadTests(BackupFixture api) : IClassFixture<BackupFixture>
{
    private static readonly byte[] Content = Enumerable.Range(0, 100_000).Select(i => (byte)(i % 251)).ToArray();

    private string Make(string extension = ".bak")
    {
        var folder = api.Folder;
        Directory.CreateDirectory(folder);
        var name = $"test_{Guid.NewGuid():N}{extension}";
        File.WriteAllBytes(Path.Combine(folder, name), Content);
        return name;
    }

    private async Task<(int Id, string Token)> SignInAsync(string role)
    {
        var user = await TestUsers.CreateAsync(api.ConnectionString, role: role);
        return (user.Id, await TestUsers.LoginAsync(api.Client, user.Username));
    }

    private Task<HttpResponseMessage> SendAsync(HttpMethod method, string url, string? token = null, string? cookie = null, long? from = null)
    {
        var request = new HttpRequestMessage(method, url);
        if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (cookie is not null) request.Headers.Add("Cookie", cookie);
        if (from is not null) request.Headers.Range = new RangeHeaderValue(from, null);
        return api.Client.SendAsync(request);
    }

    private async Task<(string Url, string Cookie)> LinkAsync(string token, string name)
    {
        var response = await SendAsync(HttpMethod.Post, $"/api/backups/{name}/link", token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var url = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("url").GetString()!;
        var set = response.Headers.GetValues("Set-Cookie").Single();
        Assert.Contains("httponly", set, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=strict", set, StringComparison.OrdinalIgnoreCase);
        return (url, set.Split(';')[0]);
    }

    [Fact]
    public async Task AnAdministratorDownloadsAFile_AndResumesItWhereItStopped()
    {
        var name = Make();
        var (_, token) = await SignInAsync(Roles.Administrator);
        var list = await (await SendAsync(HttpMethod.Get, "/api/backups", token)).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Contains(list.GetProperty("files").EnumerateArray(), f => f.GetProperty("name").GetString() == name && f.GetProperty("ready").GetBoolean());

        var (url, cookie) = await LinkAsync(token, name);
        var whole = await SendAsync(HttpMethod.Get, url, cookie: cookie);
        Assert.Equal(HttpStatusCode.OK, whole.StatusCode);
        Assert.Equal(Content, await whole.Content.ReadAsByteArrayAsync());
        Assert.NotNull(whole.Headers.ETag);

        var rest = await SendAsync(HttpMethod.Get, url, cookie: cookie, from: 60_000);
        Assert.Equal(HttpStatusCode.PartialContent, rest.StatusCode);
        Assert.Equal(Content[60_000..], await rest.Content.ReadAsByteArrayAsync());
    }

    [Theory]
    [InlineData(Roles.HR)]
    [InlineData(Roles.Supervisor)]
    public async Task NobodyElseMayListOrAsk(string role)
    {
        var name = Make();
        var (_, token) = await SignInAsync(role);
        Assert.Equal(HttpStatusCode.Forbidden, (await SendAsync(HttpMethod.Get, "/api/backups", token)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SendAsync(HttpMethod.Post, $"/api/backups/{name}/link", token)).StatusCode);
    }

    [Fact]
    public async Task AManagerListsAndDownloadsToo()
    {
        var name = Make();
        var (_, token) = await SignInAsync(Roles.Manager);
        Assert.Equal(HttpStatusCode.OK, (await SendAsync(HttpMethod.Get, "/api/backups", token)).StatusCode);
        var (url, cookie) = await LinkAsync(token, name);
        Assert.Equal(Content, await (await SendAsync(HttpMethod.Get, url, cookie: cookie)).Content.ReadAsByteArrayAsync());
    }

    [Fact]
    public async Task TheDownloadNeedsItsOwnCookie_ForThatFile_FromAnAccountStillAllowed()
    {
        var name = Make();
        var other = Make();
        var (id, token) = await SignInAsync(Roles.Administrator);
        var (url, cookie) = await LinkAsync(token, name);

        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(HttpMethod.Get, url)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(HttpMethod.Get, url, token)).StatusCode);   // a sign-in token is not a ticket
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(HttpMethod.Get, $"/api/backups/download/{other}/content", cookie: cookie)).StatusCode);
        // And the ticket is not a sign-in.
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(HttpMethod.Get, "/api/backups", cookie.Split('=', 2)[1])).StatusCode);

        await using (var db = TestUsers.NewContext(api.ConnectionString))
        {
            (await db.Users.FindAsync(id))!.IsActive = false;
            await db.SaveChangesAsync();
        }
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(HttpMethod.Get, url, cookie: cookie)).StatusCode);
    }

    [Fact]
    public async Task OnlyBackupFilesInTheFolderCanBeNamed()
    {
        var text = Make(".txt");
        var (_, token) = await SignInAsync(Roles.Administrator);
        foreach (var name in new[] { text, "..%2Fappsettings.json", "%2E%2E%5Cweb.config", "nothing.bak" })
            Assert.Equal(HttpStatusCode.NotFound, (await SendAsync(HttpMethod.Post, $"/api/backups/{name}/link", token)).StatusCode);
    }
}
