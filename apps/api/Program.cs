using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Threading.RateLimiting;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Middleware;
using HrPayroll.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Serilog;
using Serilog.Events;

const string LogTemplate = "[{Timestamp:HH:mm:ss} {Level:u3}] [{CorrelationId}] {Message:lj}{NewLine}{Exception}";

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseSerilog((context, logger) =>
{
    logger
        .MinimumLevel.Information()
        .MinimumLevel.Override("Microsoft.AspNetCore", LogEventLevel.Warning)
        .MinimumLevel.Override("Microsoft.EntityFrameworkCore", LogEventLevel.Warning)
        .Enrich.FromLogContext()
        .Enrich.WithProperty("CorrelationId", "-") // default for events outside a request; never overrides the real id
        .WriteTo.Console(outputTemplate: LogTemplate);

    if (context.Configuration.GetValue("Observability:WriteToFile", true))
    {
        var directory = context.Configuration["Observability:LogDirectory"] ?? "logs";
        logger.WriteTo.File(
            Path.Combine(directory, "hrpayroll-.log"),
            rollingInterval: RollingInterval.Day,
            retainedFileCountLimit: 30,
            outputTemplate: LogTemplate);
    }
});

// The connection string is read lazily so test hosts and environment variables can override it.
builder.Services.AddDbContext<AppDbContext>((services, options) =>
    options.UseSqlServer(services.GetRequiredService<IConfiguration>().GetConnectionString("Default")));

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<IAuditLogger, AuditLogger>();
builder.Services.AddScoped<HrPayroll.Api.Data.Audit.IAuditContext, HrPayroll.Api.Data.Audit.HttpAuditContext>();

// Authentication. Jwt settings are read lazily (when first needed) so test hosts and environment variables can
// override them; the startup check below refuses to run without a usable key.
builder.Services.AddOptions<JwtOptions>().Configure<IConfiguration>(
    (options, configuration) => configuration.GetSection(JwtOptions.SectionName).Bind(options));
builder.Services.AddSingleton<JwtTokenService>();
builder.Services.AddSingleton<IPasswordHasher<User>, PasswordHasher<User>>();
builder.Services.AddScoped<AuthService>();
builder.Services.AddScoped<UserService>();
builder.Services.AddScoped<RoleService>();
builder.Services.AddScoped<AdminSeeder>();
builder.Services.AddOptions<HrPayroll.Api.Services.Push.PushOptions>().BindConfiguration(HrPayroll.Api.Services.Push.PushOptions.SectionName);
builder.Services.AddSingleton<HrPayroll.Api.Services.Push.IPushSender, HrPayroll.Api.Services.Push.WebPushSender>();
builder.Services.AddScoped<HrPayroll.Api.Services.Push.IPushNotifier, HrPayroll.Api.Services.Push.PushNotifier>();
builder.Services.AddScoped<WorkerService>();
builder.Services.AddScoped<AuditQueryService>();
builder.Services.AddScoped<SettingsService>();
builder.Services.AddScoped<WageRedactor>();
builder.Services.AddScoped<AttendanceService>();
builder.Services.AddScoped<LeaveService>();
builder.Services.AddScoped<LeaveBalanceService>();
builder.Services.AddScoped<LeaveAttendanceSync>();
builder.Services.AddScoped<PayrollService>();
builder.Services.AddSingleton<CompanyLogo>();
builder.Services.AddSingleton<PayrollPdf>();
builder.Services.AddSingleton<PayslipPdf>();
builder.Services.AddSingleton<WorkerProfilePdf>();
builder.Services.AddScoped<WorkerProfileService>();
builder.Services.AddScoped<AttendanceExportService>();
builder.Services.AddScoped<LeaveExportService>();
builder.Services.AddScoped<PayslipService>();
builder.Services.AddScoped<DeductionService>();
builder.Services.AddScoped<SalaryAdvanceService>();
builder.Services.AddScoped<DeductionRequestService>();
builder.Services.AddScoped<SalaryPaymentService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Staff.StaffPayrollFinalisationService>();
builder.Services.AddScoped<IPayrollPeriodLock, PayrollPeriodLock>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceRedactor>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceAccountService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceCategoryService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceTransferService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinancePeriodService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceEntryService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceDashboardService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceReportService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinancePartnerService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinancePayeeService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceChequeService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceSubmitterService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceImportService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceLedgerService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceYearApprovalService>();
builder.Services.AddSingleton<HrPayroll.Api.Services.Finance.YearEndAgreementPdf>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceVatService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceInvoiceBridge>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceBillService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceAttentionService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceSearchService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceVoucherService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceLedgerExportService>();
builder.Services.AddScoped<HrPayroll.Api.Controllers.LedgerSyncFilter>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.FinanceReportExportService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.MonthlyExpenseService>();
builder.Services.AddSingleton<HrPayroll.Api.Services.Finance.MonthlyExpensePdf>();
builder.Services.AddSingleton<HrPayroll.Api.Services.Finance.IReceiptStore, HrPayroll.Api.Services.Finance.FolderReceiptStore>();

// Phase 3: office employees (QTN-HR-2026-005), stages 1 and 2.
builder.Services.AddScoped<HrPayroll.Api.Services.Staff.StaffSettingsService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Staff.StaffAttendanceService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Staff.StaffLeaveService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Staff.StaffExportService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Staff.EmployeeLoginService>();
builder.Services.AddSingleton<HrPayroll.Api.Services.Staff.StaffPayslipPdf>();
builder.Services.AddScoped<HrPayroll.Api.Services.Staff.StaffPayslipService>();
if (builder.Configuration.GetValue("Staff:RetentionEnabled", true))
{
    builder.Services.AddHostedService<HrPayroll.Api.Services.Staff.StaffRetentionService>();
}

// Phase 2 modules (QTN-HR-2026-003).
builder.Services.AddInvoicing();
builder.Services.AddLetters();
builder.Services.AddSiteProgress();
builder.Services.AddProgressClaims();
builder.Services.AddScoped<DocumentExpiryService>();
builder.Services.AddScoped<WorkerDocumentService>();
builder.Services.AddScoped<HrPayroll.Api.Services.Finance.BankStatementService>();
builder.Services.AddSingleton<DocumentReminders>();
builder.Services.AddHostedService(services => services.GetRequiredService<DocumentReminders>());
builder.Services.AddHostedService<HrPayroll.Api.Services.Finance.FinanceReminders>();
builder.Services.AddSingleton<BackupStore>();
builder.Services.AddSingleton<BackupRunner>();
builder.Services.AddSingleton<IDatabaseBackup, SqlDatabaseBackup>();
builder.Services.AddSingleton<BackupScheduler>();
builder.Services.AddHostedService(services => services.GetRequiredService<BackupScheduler>());
builder.Services.AddSingleton<BackupTicket>();

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer();
builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Configure<IOptions<JwtOptions>>((bearer, jwtOptions) =>
    {
        var jwt = jwtOptions.Value;
        bearer.MapInboundClaims = false; // keep "sub" as "sub"; name and role are already the long ClaimTypes URIs
        bearer.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwt.Issuer,
            ValidateAudience = true,
            ValidAudience = jwt.Audience,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(1),
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key)),
            ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
            NameClaimType = ClaimTypes.Name,
            RoleClaimType = ClaimTypes.Role,
        };
        bearer.Events = new JwtBearerEvents
        {
            OnTokenValidated = async context =>
            {
                var subject = context.Principal?.FindFirstValue("sub");
                var tokenName = context.Principal?.Identity?.Name;
                // A token made before stamps existed carries none and counts as stamp 0, so an upgrade signs nobody out until their password changes.
                var stamp = int.TryParse(context.Principal?.FindFirstValue(JwtTokenService.SecurityStampClaim), out var parsed) ? parsed : 0;
                if (!int.TryParse(subject, out var userId) || string.IsNullOrWhiteSpace(tokenName))
                {
                    context.Fail("Invalid account.");
                    return;
                }

                var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                var current = await db.Users.AsNoTracking()
                    .Where(user => user.Id == userId)
                    .Select(user => new { user.Username, user.Role, user.IsActive, user.SecurityStamp, user.MustChangePassword })
                    .SingleOrDefaultAsync(context.HttpContext.RequestAborted);
                if (current is null || !current.IsActive || current.SecurityStamp != stamp || !string.Equals(current.Username, tokenName, StringComparison.OrdinalIgnoreCase))
                {
                    context.Fail("Invalid account.");
                    return;
                }

                var identity = new ClaimsIdentity(context.Scheme.Name, ClaimTypes.Name, ClaimTypes.Role);
                identity.AddClaim(new Claim("sub", userId.ToString(System.Globalization.CultureInfo.InvariantCulture)));
                identity.AddClaim(new Claim(ClaimTypes.Name, current.Username));
                identity.AddClaim(new Claim(ClaimTypes.Role, current.Role));
                var (keys, isReadOnly) = await db.AccessForRoleAsync(current.Role, context.HttpContext.RequestAborted);
                foreach (var key in keys)
                    identity.AddClaim(new Claim(PermissionClaims.Type, key));
                if (isReadOnly) identity.AddClaim(new Claim(PermissionClaims.ReadOnly, "true"));
                if (current.MustChangePassword) identity.AddClaim(new Claim(PasswordChangeRequiredMiddleware.ClaimType, "true"));
                context.Principal = new ClaimsPrincipal(identity);
            },
        };
    });

builder.Services.AddSingleton<IAuthorizationMiddlewareResultHandler, UnmatchedRouteFriendlyAuthorizationResultHandler>();
builder.Services.AddScoped<Microsoft.AspNetCore.Authorization.IAuthorizationHandler, FinanceSubmitHandler>();
// Every [RequirePermission] attribute is a policy built on demand from the keys it lists.
builder.Services.AddSingleton<Microsoft.AspNetCore.Authorization.IAuthorizationPolicyProvider, PermissionPolicyProvider>();
builder.Services.AddAuthorizationBuilder()
    .AddPolicy(Policies.AnyUser, policy => policy.RequireAuthenticatedUser())
    .AddPolicy(Policies.FinanceSubmit, policy => policy.RequireAuthenticatedUser().AddRequirements(new FinanceSubmitRequirement()))
    .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());

// Login is limited per client IP (A10). The limit is read lazily so test hosts and environment variables can override
// it. Behind a reverse proxy the real client IP needs forwarded-headers support (S8).
const int DefaultLoginPerMinute = 10;
builder.Services.AddRateLimiter(_ => { });
builder.Services.AddOptions<RateLimiterOptions>().Configure<IConfiguration>((options, configuration) =>
{
    var permitLimit = configuration.GetValue("RateLimiting:LoginPerMinute", DefaultLoginPerMinute);
    if (permitLimit < 1)
    {
        permitLimit = DefaultLoginPerMinute;
    }

    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy(RateLimitPolicies.Login, httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = permitLimit,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true,
            }));
    options.OnRejected = async (context, cancellationToken) =>
    {
        if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
        {
            context.HttpContext.Response.Headers.RetryAfter =
                ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString(System.Globalization.CultureInfo.InvariantCulture);
        }

        var problem = new ProblemDetails
        {
            Status = StatusCodes.Status429TooManyRequests,
            Title = "Too many attempts. Try again later.",
        };
        await context.HttpContext.Response.WriteAsJsonAsync(
            problem, options: null, contentType: "application/problem+json", cancellationToken);
    };
});

builder.Services.AddControllers(options => options.Filters.Add<HrPayroll.Api.Data.Audit.DownloadAuditFilter>())
    .ConfigureApiBehaviorOptions(options =>
        // Automatic 400s keep the C# property names ("CurrentPassword") as error keys; the web client matches
        // them to form fields by the JSON names, so re-key them in camelCase.
        options.InvalidModelStateResponseFactory = context =>
        {
            var factory = context.HttpContext.RequestServices.GetRequiredService<ProblemDetailsFactory>();
            var details = factory.CreateValidationProblemDetails(context.HttpContext, context.ModelState);
            details.Errors = details.Errors.ToDictionary(
                error => string.Join('.', error.Key.Split('.').Select(JsonNamingPolicy.CamelCase.ConvertName)),
                error => error.Value);
            return new BadRequestObjectResult(details) { ContentTypes = { "application/problem+json" } };
        });

var app = builder.Build();

if (string.IsNullOrWhiteSpace(app.Configuration.GetConnectionString("Default")))
{
    throw new InvalidOperationException(
        "ConnectionStrings:Default is not configured. Set the ConnectionStrings__Default environment variable.");
}

var jwtKey = app.Configuration["Jwt:Key"];
if (string.IsNullOrWhiteSpace(jwtKey) || jwtKey.Length < JwtOptions.MinimumKeyLength)
{
    throw new InvalidOperationException(
        $"Jwt:Key must be at least {JwtOptions.MinimumKeyLength} characters. Set the Jwt__Key environment variable.");
}

if (app.Configuration.GetValue<bool>("Database:MigrateOnStartup"))
{
    using var scope = app.Services.CreateScope();
    var database = scope.ServiceProvider.GetRequiredService<AppDbContext>().Database;
    // An upgrade that copies or reshapes data may outlast the 30 seconds an ordinary request gets.
    database.SetCommandTimeout(TimeSpan.FromMinutes(5));
    await database.MigrateAsync();
}

// First run (A12): create the initial administrator once the database is reachable and migrated.
using (var scope = app.Services.CreateScope())
{
    await scope.ServiceProvider.GetRequiredService<AdminSeeder>().SeedWhenReadyAsync();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    if (await db.Database.CanConnectAsync() && !(await db.Database.GetPendingMigrationsAsync()).Any())
    {
        await scope.ServiceProvider.GetRequiredService<HrPayroll.Api.Services.Finance.FinanceLedgerService>().SyncAsync(app.Lifetime.ApplicationStopping);
        await scope.ServiceProvider.GetRequiredService<HrPayroll.Api.Services.Finance.FinanceVoucherService>().SyncAsync(app.Lifetime.ApplicationStopping);
    }
}

// Behind a load balancer (for example an AWS ALB that terminates HTTPS) the real client IP and scheme arrive in
// X-Forwarded-* headers. Off by default: enable it only when the server is reachable solely through that proxy,
// because it trusts those headers from any caller.
if (app.Configuration.GetValue<bool>("Hosting:BehindProxy"))
{
    var forwarded = new ForwardedHeadersOptions
    {
        ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto,
    };
    forwarded.KnownIPNetworks.Clear();
    forwarded.KnownProxies.Clear();
    app.UseForwardedHeaders(forwarded);
}

// A published build carries the web app in wwwroot, so one site serves both the API and the UI (no CORS needed).
// Hashed files under /assets never change and cache for a year; the entry page, manifest and service worker must
// always revalidate so a new release (and a changed service worker) reaches users promptly.
var webRoot = app.Environment.WebRootPath;
var hasWebApp = webRoot is not null && File.Exists(Path.Combine(webRoot, "index.html"));
var webFileOptions = new StaticFileOptions
{
    OnPrepareResponse = context =>
    {
        context.Context.Response.Headers.CacheControl = context.Context.Request.Path.StartsWithSegments("/assets")
            ? "public,max-age=31536000,immutable"
            : "no-cache";
    },
};
if (hasWebApp)
{
    app.UseDefaultFiles();
    app.UseStaticFiles(webFileOptions);
}

// Routing is placed explicitly, after the static files: the host would otherwise add it first, and an already-matched
// fallback endpoint would shadow the files above.
app.UseRouting();

app.UseMiddleware<CorrelationIdMiddleware>();
app.UseSerilogRequestLogging();
app.UseMiddleware<ExceptionHandlingMiddleware>();
app.UseRateLimiter();
app.UseAuthentication();
app.UseMiddleware<PasswordChangeRequiredMiddleware>();
app.UseMiddleware<ReadOnlyAccountMiddleware>();
app.UseMiddleware<EmployeeScopeMiddleware>();
app.UseAuthorization();

app.MapControllers();

if (hasWebApp)
{
    // Client-side routes (/payroll, /leave, ...) load the app shell; unknown /api paths stay a plain 404.
    app.MapFallbackToFile("{*path:regex(^(?!api(/|$)).*$)}", "index.html", webFileOptions).AllowAnonymous();
}

app.Run();

public partial class Program;
