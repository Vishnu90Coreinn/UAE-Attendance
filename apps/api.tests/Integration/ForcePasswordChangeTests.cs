using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

public class ForcePasswordChangeTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private const string NewPassword = "Replacement-Password-42";

    private async Task<(User User, string Token)> SignInAsync(string role)
    {
        var user = await TestUsers.CreateAsync(api.ConnectionString, role: role);
        return (user, await TestUsers.LoginAsync(api.Client, user.Username));
    }

    private Task<HttpResponseMessage> RequireAsync(int id, string token) =>
        api.SendAsync(HttpMethod.Post, $"/api/users/{id}/require-password-change", new { }, token);

    private async Task<bool> MustChangeAsync(User user) =>
        (await TestUsers.ReloadAsync(api.ConnectionString, user.Id)).MustChangePassword;

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.Clone();

    [Fact]
    public async Task AnOpenSignIn_IsHeldUntilTheNewPasswordIsSet()
    {
        var (_, admin) = await SignInAsync(Roles.Administrator);
        var (target, token) = await SignInAsync(Roles.Manager);
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/users", token)).StatusCode);

        var asked = await RequireAsync(target.Id, admin);
        Assert.Equal(HttpStatusCode.OK, asked.StatusCode);
        Assert.True((await JsonAsync(asked)).GetProperty("mustChangePassword").GetBoolean());

        var refused = await api.GetAsync("/api/users", token);
        Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
        Assert.Equal(PasswordChangeRequiredMiddleware.Message, (await JsonAsync(refused)).GetProperty("title").GetString());
        var me = await api.GetAsync("/api/auth/me", token);
        Assert.True((await JsonAsync(me)).GetProperty("mustChangePassword").GetBoolean());

        var changed = await api.SendAsync(HttpMethod.Post, "/api/auth/change-password",
            new { currentPassword = TestUsers.DefaultPassword, newPassword = NewPassword }, token);
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        var renewed = await JsonAsync(changed);
        Assert.False(renewed.GetProperty("user").GetProperty("mustChangePassword").GetBoolean());
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/users", renewed.GetProperty("token").GetString())).StatusCode);
        Assert.False(await MustChangeAsync(target));
    }

    [Fact]
    public async Task ARequest_CanBeWithdrawn()
    {
        var (_, admin) = await SignInAsync(Roles.Administrator);
        var (target, token) = await SignInAsync(Roles.Manager);
        await RequireAsync(target.Id, admin);

        var cancelled = await api.SendAsync(HttpMethod.Delete, $"/api/users/{target.Id}/require-password-change", null, admin);

        Assert.Equal(HttpStatusCode.OK, cancelled.StatusCode);
        Assert.False(await MustChangeAsync(target));
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/users", token)).StatusCode);
    }

    [Fact]
    public async Task AManager_AsksOnlyTheAccountsTheyLookAfter()
    {
        var (manager, token) = await SignInAsync(Roles.Manager);
        var (otherManager, _) = await SignInAsync(Roles.Manager);
        var (administrator, _) = await SignInAsync(Roles.Administrator);
        var (supervisor, _) = await SignInAsync(Roles.Supervisor);
        var employee = await TestUsers.CreateAsync(api.ConnectionString, role: Roles.Employee);
        var inactive = await TestUsers.CreateAsync(api.ConnectionString, role: Roles.Supervisor, isActive: false);

        Assert.Equal(HttpStatusCode.Forbidden, (await RequireAsync(administrator.Id, token)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await RequireAsync(otherManager.Id, token)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await RequireAsync(manager.Id, token)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await RequireAsync(inactive.Id, token)).StatusCode);

        var all = await api.SendAsync(HttpMethod.Post, "/api/users/require-password-change", new { }, token);

        Assert.Equal(HttpStatusCode.OK, all.StatusCode);
        Assert.True((await JsonAsync(all)).GetProperty("count").GetInt32() >= 2);
        Assert.True(await MustChangeAsync(supervisor));
        Assert.True(await MustChangeAsync(employee));
        Assert.False(await MustChangeAsync(manager));
        Assert.False(await MustChangeAsync(otherManager));
        Assert.False(await MustChangeAsync(administrator));
        Assert.False(await MustChangeAsync(inactive));
    }

    [Theory]
    [InlineData(Roles.Supervisor)]
    [InlineData(Roles.HR)]
    [InlineData(Roles.Viewer)]
    public async Task NobodyElse_MayAsk(string role)
    {
        var (_, token) = await SignInAsync(role);
        var target = await TestUsers.CreateAsync(api.ConnectionString);

        Assert.Equal(HttpStatusCode.Forbidden, (await RequireAsync(target.Id, token)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await api.SendAsync(HttpMethod.Post, "/api/users/require-password-change", new { }, token)).StatusCode);
        Assert.False(await MustChangeAsync(target));
    }
}
