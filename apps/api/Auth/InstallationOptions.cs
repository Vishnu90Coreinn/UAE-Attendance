namespace HrPayroll.Api.Auth;

/// <summary>
/// What differs from one installation to another, read from the "Installation" configuration section. The defaults are the
/// first installation's, so a site with no such section behaves as it always has.
/// </summary>
public sealed class InstallationOptions
{
    public const string Section = "Installation";

    /// <summary>The company's full name, shown before the settings have loaded.</summary>
    public string Name { get; set; } = "DE AKS BE GLASS & ALUMINIUM CO. L.L.C S.O.C";

    /// <summary>Used in the browser tab.</summary>
    public string ShortName { get; set; } = "DE AKS BE";

    /// <summary>The name under the installed app's icon.</summary>
    public string AppName { get; set; } = "DXB HR & FINANCE";

    /// <summary>Money screens only: attendance, leave, payroll, letters and site work are switched off for every role.</summary>
    public bool FinanceOnly { get; set; }

    /// <summary>The heading of the invoice quantity column.</summary>
    public string QuantityLabel { get; set; } = "Area";

    /// <summary>Whether invoices carry LPO, PC, project and scope references.</summary>
    public bool JobReferences { get; set; } = true;

    /// <summary>Starting data for a new site; "ayurveda", or empty for none.</summary>
    public string Profile { get; set; } = "";

    /// <summary>A folder under /icons to serve the app icons from; empty serves the built ones.</summary>
    public string IconSet { get; set; } = "";

    /// <summary>The permission areas a finance-only installation keeps.</summary>
    private static readonly string[] FinanceAreas = ["finance.", "invoices.", "users.", "roles.", "audit.", "settings."];

    /// <summary>Whether this installation has the screen behind a permission key at all.</summary>
    public bool Offers(string key) =>
        !FinanceOnly || (key != Permissions.Settings.Staff && FinanceAreas.Any(area => key.StartsWith(area, StringComparison.Ordinal)));
}
