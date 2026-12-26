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
}
