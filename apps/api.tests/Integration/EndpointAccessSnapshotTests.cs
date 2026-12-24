using System.Net;
using System.Net.Http.Headers;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.RegularExpressions;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Tests.Helpers;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.ActionConstraints;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>
/// Hands the test the API's list of actions, and puts the name of the action that answered each request on the response,
/// so a request that never reached its endpoint cannot be counted as allowed.
/// </summary>
public sealed class AccessSnapshotFixture : ApiFixture
{
    public const string MatchedHeader = "X-Test-Matched-Action";

    private readonly Probe _probe = new();

    public IReadOnlyList<ControllerActionDescriptor> Actions =>
        _probe.Services!.GetRequiredService<IActionDescriptorCollectionProvider>().ActionDescriptors.Items
            .OfType<ControllerActionDescriptor>()
            .Where(a => a.ControllerTypeInfo.Assembly == typeof(Program).Assembly)
            .ToList();

    protected override void ConfigureTestServices(IServiceCollection services) => services.AddSingleton<IStartupFilter>(_probe);

    private sealed class Probe : IStartupFilter
    {
        public IServiceProvider? Services { get; private set; }

        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            Services = app.ApplicationServices;
            app.Use((context, following) =>
            {
                context.Response.OnStarting(() =>
                {
                    var action = context.GetEndpoint()?.Metadata.GetMetadata<ControllerActionDescriptor>();
                    if (action is not null) context.Response.Headers[MatchedHeader] = action.Id;
                    return Task.CompletedTask;
                });
                return following(context);
            });
            next(app);
        };
    }
}

/// <summary>
/// Records which account may call which endpoint, in <c>endpoint-access.txt</c> beside this file. It is the safety net for
/// moving from fixed roles to configurable permissions: the built-in roles must keep exactly the same access.
///
/// Rows come from the API's own list of actions, so a new endpoint fails the test until its access is recorded.
///
/// "yes" means the request got past authorization (the answer may still be "not found" or "invalid"); "-" means it was
/// refused with 401 or 403. Every request uses ids that do not exist and an empty body, so this covers access to the
/// endpoint, not rules that depend on the record (own deductions, locked pay fields, hidden wages): those have their own tests.
///
/// After an intended change, run the test once with the environment variable UPDATE_ACCESS_SNAPSHOT=1 and review the diff.
/// </summary>
public class EndpointAccessSnapshotTests(AccessSnapshotFixture api) : IClassFixture<AccessSnapshotFixture>
{
    private sealed record Account(string Column, string? Role, bool CanSubmitExpenses = false);

    private static readonly Account[] Accounts =
    [
        new("Anon", null),
        new("Admin", Roles.Administrator),
        new("Manager", Roles.Manager),
        new("Supervisor", Roles.Supervisor),
        new("HR", Roles.HR),
        new("Partner", Roles.Viewer),
        new("Employee", Roles.Employee),
        new("Sup+exp", Roles.Supervisor, true),
        new("HR+exp", Roles.HR, true),
        new("Emp+exp", Roles.Employee, true),
    ];

    [Fact]
    public async Task EveryEndpoint_AllowsExactlyTheRecordedAccounts()
    {
        var tokens = new Dictionary<Account, string?>();
        foreach (var account in Accounts) tokens[account] = await SignInAsync(account);

        var endpoints = api.Actions
            .SelectMany(action => Verbs(action).Select(verb => (Action: action, Verb: verb, Template: action.AttributeRouteInfo!.Template!)))
            .OrderBy(e => e.Template, StringComparer.Ordinal).ThenBy(e => e.Verb, StringComparer.Ordinal)
            .Select(e => (e.Action, e.Verb, e.Template, Body: "{}", Note: ""))
            .ToList();
        Assert.NotEmpty(endpoints);

        // The one endpoint whose answer depends on what is sent: linking an existing login, as opposed to creating one.
        var link = endpoints.FindIndex(e => e.Verb == "POST" && e.Template == "api/staff/employees/{workerId:int}/login");
        endpoints.Insert(link + 1, endpoints[link] with { Body = """{"linkUserId":999999}""", Note = " (link existing)" });

        var names = endpoints.Select(e => $"{e.Verb} /{Regex.Replace(e.Template, @":[^}]+\}", "}")}{e.Note}").ToList();
        var width = names.Max(n => n.Length);
        var table = new StringBuilder();
        table.Append("Endpoint".PadRight(width));
        foreach (var account in Accounts) table.Append("  ").Append(account.Column.PadRight(10));
        table.Length = table.ToString().TrimEnd().Length;
        table.Append('\n');

        var notReached = new List<string>();
        for (var i = 0; i < endpoints.Count; i++)
        {
            var (action, verb, template, body, _) = endpoints[i];
            var anonymous = action.EndpointMetadata.OfType<IAllowAnonymous>().Any();
            var row = new StringBuilder(names[i].PadRight(width));
            foreach (var account in Accounts)
            {
                using var response = await api.Client.SendAsync(BuildRequest(action, verb, template, body, tokens[account]));
                var status = response.StatusCode;
                // This one needs no id, so it really runs: without undoing it, every account asked here would be refused from then on.
                if (template == "api/users/require-password-change") await ForgetPasswordRequestsAsync();
                var refused = status is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden;

                var reached = response.Headers.TryGetValues(AccessSnapshotFixture.MatchedHeader, out var matched)
                    && matched.Single() == action.Id;
                // A crash after authorization clears the matched endpoint, so a 500 counts as having got through.
                if (!reached && status != HttpStatusCode.InternalServerError && !(refused && tokens[account] is null))
                    notReached.Add($"{names[i]} as {account.Column}: {(int)status}");
                // A signed-in account is never "unauthorized": that would mean the test's own sign-in stopped working.
                if (status == HttpStatusCode.Unauthorized && tokens[account] is not null && !anonymous)
                    notReached.Add($"{names[i]} as {account.Column}: signed out");

                row.Append("  ").Append((refused && !(anonymous && account.Role is null) ? "-" : "yes").PadRight(10));
            }
            table.Append(row.ToString().TrimEnd()).Append('\n');
        }

        Assert.True(notReached.Count == 0, "Requests that did not reach their endpoint:\n" + string.Join('\n', notReached));
        CompareWithRecorded(table.ToString());
    }

    private async Task ForgetPasswordRequestsAsync()
    {
        await using var db = TestUsers.NewContext(api.ConnectionString);
        await db.Users.Where(u => u.MustChangePassword).ExecuteUpdateAsync(u => u.SetProperty(x => x.MustChangePassword, false));
    }

    private async Task<string?> SignInAsync(Account account)
    {
        if (account.Role is null) return null;
        var user = await TestUsers.CreateAsync(api.ConnectionString, role: account.Role);
        if (account.CanSubmitExpenses)
        {
            await using var db = TestUsers.NewContext(api.ConnectionString);
            db.Users.Attach(user).Entity.CanSubmitExpenses = true;
            await db.SaveChangesAsync();
        }
        return await TestUsers.LoginAsync(api.Client, user.Username);
    }

    private static IEnumerable<string> Verbs(ControllerActionDescriptor action) =>
        action.ActionConstraints?.OfType<HttpMethodActionConstraint>().SelectMany(c => c.HttpMethods)
        ?? throw new InvalidOperationException($"{action.DisplayName} has no HTTP method.");

    private static HttpRequestMessage BuildRequest(ControllerActionDescriptor action, string verb, string template, string body, string? token)
    {
        var path = Regex.Replace(template, @"\{(\w+)[^}]*\}", m => m.Groups[1].Value switch
        {
            "date" => "2000-01-02",
            "month" => "2000-01",
            "year" => "2000",
            "format" => "pdf",
            "kind" => "logo",
            _ => "999999",
        });
        var request = new HttpRequestMessage(new HttpMethod(verb), "/" + path);
        if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (verb is "GET" or "HEAD") return request;

        var takesForm = action.Parameters.Any(p => p.BindingInfo?.BindingSource is { } source
            && (source == BindingSource.Form || source == BindingSource.FormFile));
        request.Content = takesForm
            ? new MultipartFormDataContent { { new StringContent("1"), "unused" } }
            : new StringContent(body, Encoding.UTF8, "application/json");
        return request;
    }

    private static void CompareWithRecorded(string actual, [CallerFilePath] string thisFile = "")
    {
        var path = Path.Combine(Path.GetDirectoryName(thisFile)!, "endpoint-access.txt");
        if (Environment.GetEnvironmentVariable("UPDATE_ACCESS_SNAPSHOT") == "1")
        {
            File.WriteAllText(path, actual);
            return;
        }

        Assert.True(File.Exists(path), $"No recorded access at {path}. Run once with UPDATE_ACCESS_SNAPSHOT=1.");
        var recorded = File.ReadAllText(path).Replace("\r\n", "\n");
        if (recorded == actual) return;

        var before = recorded.Split('\n');
        var after = actual.Split('\n');
        Assert.Fail("Endpoint access changed.\n"
            + string.Join('\n', before.Except(after).Select(l => "- " + l))
            + "\n" + string.Join('\n', after.Except(before).Select(l => "+ " + l))
            + $"\nColumns: {after[0]}");
    }
}
