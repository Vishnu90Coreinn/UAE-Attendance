using System.Net;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>What the User Manager is told about an account: last sign-in, lockout, the role in words and recent activity.</summary>
public class UserDirectoryTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private async Task<(User User, string Token)> SignInAsync(string role)
    {
        var user = await TestUsers.CreateAsync(api.ConnectionString, role: role);
        return (user, await TestUsers.LoginAsync(api.Client, user.Username));
    }

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.Clone();

    private async Task<JsonElement> ListedAsync(int id, string token) =>
        (await JsonAsync(await api.GetAsync("/api/users", token))).EnumerateArray().Single(x => x.GetProperty("id").GetInt32() == id);

    [Fact]
    public async Task TheList_SaysWhenEachAccountSignedIn_AndWhetherItIsLocked()
    {
        var (_, admin) = await SignInAsync(Roles.Administrator);
        var quiet = await TestUsers.CreateAsync(api.ConnectionString);
        var locked = await TestUsers.CreateAsync(api.ConnectionString, lockoutEndUtc: DateTime.UtcNow.AddMinutes(10));
        var expired = await TestUsers.CreateAsync(api.ConnectionString, lockoutEndUtc: DateTime.UtcNow.AddMinutes(-10));

        var before = await ListedAsync(quiet.Id, admin);
        Assert.Equal(JsonValueKind.Null, before.GetProperty("lastSignInUtc").ValueKind);
        Assert.NotEqual("", before.GetProperty("roleDescription").GetString());

        await TestUsers.LoginAsync(api.Client, quiet.Username);

        Assert.Equal(JsonValueKind.String, (await ListedAsync(quiet.Id, admin)).GetProperty("lastSignInUtc").ValueKind);
        Assert.Equal(JsonValueKind.String, (await ListedAsync(locked.Id, admin)).GetProperty("lockedUntilUtc").ValueKind);
        Assert.Equal(JsonValueKind.Null, (await ListedAsync(expired.Id, admin)).GetProperty("lockedUntilUtc").ValueKind);
    }

    [Fact]
    public async Task Activity_ListsAccountEventsNewestFirst_OnlyForAccountsTheCallerSees()
    {
        var (_, admin) = await SignInAsync(Roles.Administrator);
        var (_, manager) = await SignInAsync(Roles.Manager);
        var (supervisor, _) = await SignInAsync(Roles.Supervisor);
        var (otherManager, _) = await SignInAsync(Roles.Manager);
        await api.SendAsync(HttpMethod.Post, $"/api/users/{supervisor.Id}/require-password-change", new { }, admin);

        var response = await api.GetAsync($"/api/users/{supervisor.Id}/activity", manager);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var actions = (await JsonAsync(response)).EnumerateArray().Select(x => x.GetProperty("action").GetString()).ToList();
        Assert.Equal(["PasswordChangeRequired", "LoginSucceeded"], actions);
        Assert.Equal(HttpStatusCode.NotFound, (await api.GetAsync($"/api/users/{otherManager.Id}/activity", manager)).StatusCode);
    }
}
