namespace HrPayroll.Api.Auth;

/// <summary>How keys depend on each other, which ones deserve a second look, and which only read.</summary>
public static class PermissionRules
{
    /// <summary>Only the Administrator decides who else may manage roles, or read the audit log.</summary>
    public static readonly IReadOnlySet<string> AdministratorGives = new HashSet<string> { Permissions.RolesAccess.Manage, Permissions.Audit.View, Permissions.Audit.Export };

    /// <summary>Keys worth a second look before they are given: pay, money, deletion, locking and accounts.</summary>
    public static readonly IReadOnlySet<string> Sensitive = new HashSet<string>
    {
        Permissions.Workers.PayView, Permissions.Workers.PayEdit, Permissions.Workers.Delete, Permissions.Workers.LoginManage,
        Permissions.Leave.Delete, Permissions.Payroll.Pay, Permissions.Payroll.Finalise, Permissions.Deductions.Own, Permissions.Deductions.Approve,
        Permissions.Deductions.AdvancesCancel,
        Permissions.StaffPayroll.Finalise, Permissions.Invoices.Delete, Permissions.Invoices.Cancel, Permissions.Invoices.PaymentRemove,
        Permissions.SiteProgress.Delete, Permissions.Finance.BooksCloseYear, Permissions.Finance.BooksAdmin,
        Permissions.Finance.SetupMonthLock, Permissions.Finance.StatementsDelete, Permissions.Users.Manage, Permissions.RolesAccess.Manage,
        Permissions.Audit.View, Permissions.Audit.Export,
    };

    /// <summary>Keys that change nothing: all a read-only role can hold.</summary>
    public static bool OnlyReads(string key) =>
        key.EndsWith(".view", StringComparison.Ordinal) || key.EndsWith(".export", StringComparison.Ordinal)
        || key == Permissions.Letters.Download || key == Permissions.StaffPayroll.Payslip;

    /// <summary>
    /// The keys a key cannot work without: its own page's view key, and the other pages whose records its screen reads.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string[]> Requires = Build();

    /// <summary>The given keys together with everything they require.</summary>
    public static IReadOnlySet<string> WithRequired(IEnumerable<string> keys)
    {
        var held = new HashSet<string>();
        var waiting = new Stack<string>(keys);
        while (waiting.TryPop(out var key))
        {
            if (!held.Add(key)) continue;
            foreach (var needed in Requires.GetValueOrDefault(key, [])) waiting.Push(needed);
        }

        return held;
    }

    /// <summary>Keep a denied salary switch denied, including on roles saved before payroll required it.</summary>
    public static IReadOnlySet<string> WithoutDeniedSalaryAccess(IEnumerable<string> keys)
    {
        var held = keys.ToHashSet();
        return held.Contains(Permissions.Workers.PayView) ? held
            : held.Where(key => !WithRequired([key]).Contains(Permissions.Workers.PayView)).ToHashSet();
    }

    private static Dictionary<string, string[]> Build()
    {
        var all = Permissions.All.Select(p => p.Key).ToHashSet();
        var requires = new Dictionary<string, List<string>>();
        void Need(string key, params string[] needed)
        {
            if (!requires.TryGetValue(key, out var list)) requires[key] = list = [];
            list.AddRange(needed.Where(n => n != key && !list.Contains(n)));
        }

        foreach (var key in all)
        {
            // "finance.bills.pay" needs "finance.bills.view"; "workers.pay.edit" needs "workers.view".
            var parts = key.Split('.');
            var view = parts[0] == "finance" ? $"finance.{parts[1]}.view" : $"{parts[0]}.view";
            if (all.Contains(view) && view != key) Need(key, view);
        }

        // Letters: raising a request, and preparing one's own, do not open everybody's requests.
        requires.Remove(Permissions.Letters.Request);
        requires.Remove(Permissions.Letters.PrepareOwn);
        Need(Permissions.Letters.PrepareOwn, Permissions.Letters.Request);
        Need(Permissions.Letters.Request, Permissions.Workers.View);

        // The dashboard summarises these pages.
        Need(Permissions.Dashboard.View, Permissions.Workers.View, Permissions.Attendance.View, Permissions.Leave.View,
            Permissions.Payroll.View, Permissions.StaffAttendance.View, Permissions.StaffLeave.View, Permissions.StaffPayroll.View,
            Permissions.Invoices.View);

        // Roles are a tab of the User Manager.
        Need(Permissions.RolesAccess.Manage, Permissions.Users.View);

        // Apartments are saved with the report, which takes editing it.
        Need(Permissions.SiteProgress.Apartments, Permissions.SiteProgress.Edit);

        // A lock is saved with the floors, which takes editing them.
        Need(Permissions.SiteProgress.Lock, Permissions.SiteProgress.Edit);

        // A claim is marked against the project's WIR-approved floors; an LPO names a project and a client.
        Need(Permissions.ProgressClaims.Edit, Permissions.SiteProgress.View);
        // Submitting, reopening and deleting a claim all start from having it open to work on.
        Need(Permissions.ProgressClaims.Submit, Permissions.ProgressClaims.Edit);
        Need(Permissions.ProgressClaims.Reopen, Permissions.ProgressClaims.Edit);
        Need(Permissions.ProgressClaims.Delete, Permissions.ProgressClaims.Edit);
        Need(Permissions.ProgressClaims.Lpos, Permissions.SiteProgress.View, Permissions.Invoices.View);
        Need(Permissions.ProgressClaims.LposAdd, Permissions.SiteProgress.View, Permissions.Invoices.View);
        Need(Permissions.ProgressClaims.LposDelete, Permissions.SiteProgress.View, Permissions.Invoices.View);
        // Raising a claim's tax invoice creates an invoice, and linking one picks from the invoice list.
        Need(Permissions.ProgressClaims.Invoice, Permissions.Invoices.Create, Permissions.Invoices.View);

        // Nobody changes pay they cannot see.
        Need(Permissions.Workers.PayEdit, Permissions.Workers.PayView);
        // Payroll reports contain individual salaries. Removing salary visibility must remove these routes too.
        Need(Permissions.Payroll.View, Permissions.Workers.PayView);
        Need(Permissions.StaffPayroll.View, Permissions.Workers.PayView);

        // Screens that list workers.
        Need(Permissions.Attendance.View, Permissions.Workers.View);
        Need(Permissions.Leave.View, Permissions.Workers.View);

        return requires.ToDictionary(pair => pair.Key, pair => pair.Value.ToArray());
    }
}
