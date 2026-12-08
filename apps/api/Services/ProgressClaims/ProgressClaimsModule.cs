namespace HrPayroll.Api.Services;

/// <summary>Registers the services of the progress claims module.</summary>
public static class ProgressClaimsModule
{
    public static IServiceCollection AddProgressClaims(this IServiceCollection services)
    {
        services.AddScoped<ProgressClaimService>();
        services.AddSingleton<ProgressClaimPdf>();
        return services;
    }
}
