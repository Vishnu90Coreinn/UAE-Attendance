using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

public class EmailSignInTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private async Task<string> AdminAsync()
    {
        var user = await TestUsers.CreateAsync(api.ConnectionString, role: Roles.Administrator);
        return await TestUsers.LoginAsync(api.Client, user.Username);
    }

    private Task<HttpResponseMessage> CreateAsync(string token, string username, string? email) =>
        api.SendAsync(HttpMethod.Post, "/api/users", new { username, password = TestUsers.DefaultPassword, role = Roles.Supervisor, email }, token);

    private Task<HttpResponseMessage> SignInAsync(string username) =>
        api.Client.PostAsJsonAsync("/api/auth/login", new { username, password = TestUsers.DefaultPassword });

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.Clone();

    [Fact]
    public async Task AnAccountSignsInWithItsUsernameOrEmail_InAnyCase_UntilTheEmailIsRemoved()
    {
        var admin = await AdminAsync();
        var username = TestUsers.UniqueName("mail");
        var email = $"{username}@example.com";
        var created = await JsonAsync(await CreateAsync(admin, username, $"  {email} "));
        Assert.Equal(email, created.GetProperty("email").GetString());
        var id = created.GetProperty("id").GetInt32();

        Assert.Equal(HttpStatusCode.OK, (await SignInAsync(username)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SignInAsync(email.ToUpperInvariant())).StatusCode);

        // An update that says nothing about the email keeps it.
        await api.SendAsync(HttpMethod.Put, $"/api/users/{id}", new { role = Roles.Supervisor, active = true }, admin);
        Assert.Equal(HttpStatusCode.OK, (await SignInAsync(email)).StatusCode);

        await api.SendAsync(HttpMethod.Put, $"/api/users/{id}", new { role = Roles.Supervisor, active = true, email = "" }, admin);
        Assert.Equal(HttpStatusCode.Unauthorized, (await SignInAsync(email)).StatusCode);
    }

    [Fact]
    public async Task AnEmailCannotBeSharedOrMalformed()
    {
        var admin = await AdminAsync();
        var first = TestUsers.UniqueName("one");
        var email = $"{first}@example.com";
        Assert.Equal(HttpStatusCode.Created, (await CreateAsync(admin, first, email)).StatusCode);

        Assert.Equal(HttpStatusCode.BadRequest, (await CreateAsync(admin, TestUsers.UniqueName("two"), email)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await CreateAsync(admin, TestUsers.UniqueName("bad"), "not-an-email")).StatusCode);
        // A username that is somebody's email would make the sign-in box ambiguous.
        Assert.Equal(HttpStatusCode.BadRequest, (await CreateAsync(admin, email, null)).StatusCode);
        // Accounts without an email do not collide with each other.
        Assert.Equal(HttpStatusCode.Created, (await CreateAsync(admin, TestUsers.UniqueName("none"), null)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await CreateAsync(admin, TestUsers.UniqueName("none"), "  ")).StatusCode);
    }

    [Fact]
    public async Task AUsernameWorksOnceAfterAnEmailIsAdded_ThenOnlyTheEmail()
    {
        var admin = await AdminAsync();
        var username = TestUsers.UniqueName("once");
        var email = $"{username}@example.com";
        var id = (await JsonAsync(await CreateAsync(admin, username, email))).GetProperty("id").GetInt32();

        var first = await SignInAsync(username);
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Contains(email, (await JsonAsync(first)).GetProperty("notice").GetString());

        var second = await SignInAsync(username);
        Assert.Equal(HttpStatusCode.Forbidden, second.StatusCode);
        Assert.Contains("email", (await JsonAsync(second)).GetProperty("title").GetString());
        // A wrong password still says nothing about the account.
        var wrong = await api.Client.PostAsJsonAsync("/api/auth/login", new { username, password = "not-the-password" });
        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);

        var byEmail = await SignInAsync(email);
        Assert.Equal(HttpStatusCode.OK, byEmail.StatusCode);
        Assert.Equal(JsonValueKind.Null, (await JsonAsync(byEmail)).GetProperty("notice").ValueKind);

        // A new address allows the username one more time.
        await api.SendAsync(HttpMethod.Put, $"/api/users/{id}", new { role = Roles.Supervisor, active = true, email = "new." + email }, admin);
        Assert.Equal(HttpStatusCode.OK, (await SignInAsync(username)).StatusCode);
    }
}
