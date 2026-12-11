using System.Security.Claims;
using HrPayroll.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace HrPayroll.Api.Auth;

/// <summary>
/// How a signed-in user's permission keys travel: they are read from the database when the token is validated, on every
/// request, so a change to a role applies at once. They are never taken from the token itself.
/// </summary>
public static class PermissionClaims
{
    public const string Type = "perm";

    /// <summary>Present on an account whose role can never save anything.</summary>
    public const string ReadOnly = "readonly";

    public static bool IsReadOnlyAccount(this ClaimsPrincipal? user) => user?.HasClaim(c => c.Type == ReadOnly) == true;

    public static bool Can(this ClaimsPrincipal? user, string key) => user?.HasClaim(Type, key) == true;

    /// <summary>
    /// What a role allows, by name. The Administrator holds every key without any rows in the database; a read-only role
    /// holds only the keys that change nothing. No role holds a key for a screen the installation does not offer.
    /// </summary>
    public static async Task<(IReadOnlyList<string> Keys, bool IsReadOnly)> AccessForRoleAsync(this AppDbContext db, string role, InstallationOptions installation, CancellationToken ct)
    {
        var (keys, isReadOnly) = await db.StoredAccessAsync(role, ct);
        return (keys.Where(installation.Offers).ToList(), isReadOnly);
    }

    private static async Task<(IReadOnlyList<string> Keys, bool IsReadOnly)> StoredAccessAsync(this AppDbContext db, string role, CancellationToken ct)
    {
        if (role == Roles.Administrator) return (Permissions.All.Select(p => p.Key).ToList(), false);
        var found = await db.Roles.AsNoTracking().Where(r => r.Name == role)
            .Select(r => new { r.IsReadOnly, Keys = r.Permissions.Select(p => p.PermissionKey).ToList() })
            .SingleOrDefaultAsync(ct);
        if (found is null) return ([], false);
        var held = (found.IsReadOnly ? found.Keys.Where(PermissionRules.OnlyReads) : found.Keys).ToHashSet();
        // Existing roles may predate the payroll salary dependency. Do not grant salary visibility implicitly,
        // or expose payroll through another key (exports, payslips or the dashboard) while it is switched off.
        return (PermissionRules.WithoutDeniedSalaryAccess(held).ToList(), found.IsReadOnly);
    }
}

/// <summary>Lets in a signed-in user who holds at least one of the listed keys.</summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public class RequirePermissionAttribute : AuthorizeAttribute
{
    public const string PolicyPrefix = "perm:";

    public RequirePermissionAttribute(params string[] anyOf) => Policy = PolicyPrefix + string.Join('|', anyOf);
}

/// <summary>
/// For lists several finance screens need (accounts, categories, payees and the like): any finance page's view key, or a
/// setup key, is enough.
/// </summary>
public sealed class RequireAnyFinanceAttribute() : RequirePermissionAttribute(Keys)
{
    public static readonly string[] Keys =
    [
        Permissions.Finance.OverviewView, Permissions.Finance.AccountsView, Permissions.Finance.ExpensesView, Permissions.Finance.IncomeView,
        Permissions.Finance.BillsView, Permissions.Finance.PettyCashView, Permissions.Finance.ChequesView, Permissions.Finance.VouchersView,
        Permissions.Finance.PayeesView, Permissions.Finance.PartnersView, Permissions.Finance.VatView, Permissions.Finance.BooksView,
        Permissions.Finance.ReportsView, Permissions.Finance.SetupCategories, Permissions.Finance.SetupTaxPeriod,
        Permissions.Finance.SetupMonthLock, Permissions.Finance.SetupStaff, Permissions.Finance.SetupNumbering,
    ];
}

/// <summary>
/// For the account list: any finance page, or a payment made elsewhere (salaries, advances, invoices), which has to say
/// which account the money moves through. Callers with no finance key get names only.
/// </summary>
public sealed class RequireAccountChoiceAttribute() : RequirePermissionAttribute(
    [.. RequireAnyFinanceAttribute.Keys, Permissions.Payroll.Pay, Permissions.Deductions.Advances, Permissions.Invoices.PaymentAdd]);

/// <summary>On an endpoint that answers on screen or as a file: asking for a file (<c>?format=</c>) also needs this key.</summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class DownloadRequiresAttribute(string key) : ActionFilterAttribute
{
    public override void OnActionExecuting(ActionExecutingContext context)
    {
        var format = context.HttpContext.Request.Query["format"].ToString();
        if (format.Length > 0 && !format.Equals("json", StringComparison.OrdinalIgnoreCase) && !context.HttpContext.User.Can(key))
            context.Result = new ForbidResult();
    }
}

/// <summary>Builds the policy behind each <see cref="RequirePermissionAttribute"/>; every other policy is registered as usual.</summary>
public sealed class PermissionPolicyProvider(IOptions<AuthorizationOptions> options) : DefaultAuthorizationPolicyProvider(options)
{
    public override async Task<AuthorizationPolicy?> GetPolicyAsync(string policyName)
    {
        if (!policyName.StartsWith(RequirePermissionAttribute.PolicyPrefix, StringComparison.Ordinal))
            return await base.GetPolicyAsync(policyName);

        var keys = policyName[RequirePermissionAttribute.PolicyPrefix.Length..].Split('|');
        return new AuthorizationPolicyBuilder()
            .RequireAuthenticatedUser()
            .RequireAssertion(context => keys.Any(context.User.Can))
            .Build();
    }
}
