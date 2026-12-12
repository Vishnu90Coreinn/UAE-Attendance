using System.Security.Claims;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.JsonWebTokens;

namespace HrPayroll.Api.Controllers;

[ApiController]
[Route("api/auth")]
public sealed class AuthController(AppDbContext db, AuthService authService, JwtTokenService tokenService, IOptions<InstallationOptions> installation) : ControllerBase
{
    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.Login)]
    public async Task<ActionResult<LoginResponse>> Login(LoginRequest request, CancellationToken cancellationToken)
    {
        var result = await authService.LoginAsync(request.Username, request.Password, cancellationToken);

        switch (result.Outcome)
        {
            case LoginOutcome.Success:
                var user = result.User!;
                var (token, expiresUtc) = tokenService.CreateToken(user);
                return Ok(new LoginResponse(token, expiresUtc, new CurrentUserResponse(user.Id, user.Username, user.Role, await EmployeeIdAsync(user.Id, cancellationToken), user.CanSubmitExpenses, (await db.AccessForRoleAsync(user.Role, installation.Value, cancellationToken)).Keys, await HiddenOnPhoneAsync(user.Role, cancellationToken))));

            case LoginOutcome.Locked:
                return Failure(StatusCodes.Status423Locked, "Account temporarily locked. Try again later.");

            default:
                // One body for unknown user, wrong password and inactive user; nothing request-specific in it.
                return Failure(StatusCodes.Status401Unauthorized, "Invalid username or password.");
        }
    }

    [HttpGet("me")]
    [Authorize(Policy = Policies.AnyUser)]
    public async Task<ActionResult<CurrentUserResponse>> Me(CancellationToken cancellationToken)
    {
        if (CurrentUserId() is not { } userId)
        {
            return Unauthorized();
        }

        var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == userId, cancellationToken);
        if (user is null || !user.IsActive)
        {
            return Unauthorized();
        }

        return Ok(new CurrentUserResponse(user.Id, user.Username, user.Role, await EmployeeIdAsync(user.Id, cancellationToken), user.CanSubmitExpenses, (await db.AccessForRoleAsync(user.Role, installation.Value, cancellationToken)).Keys, await HiddenOnPhoneAsync(user.Role, cancellationToken)));
    }

    [HttpPost("change-password")]
    [Authorize(Policy = Policies.AnyUser)]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest request, CancellationToken cancellationToken)
    {
        var userId = CurrentUserId();
        if (userId is null)
        {
            return Unauthorized();
        }

        var result = await authService.ChangePasswordAsync(
            userId.Value, request.CurrentPassword, request.NewPassword, cancellationToken);

        switch (result.Outcome)
        {
            case ChangePasswordOutcome.Success:
                // The change ended every earlier sign-in, this one included, so the person who made it is handed a new token to carry on with.
                var user = await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId.Value, cancellationToken);
                var (token, expiresUtc) = tokenService.CreateToken(user);
                return Ok(new LoginResponse(token, expiresUtc, new CurrentUserResponse(user.Id, user.Username, user.Role, await EmployeeIdAsync(user.Id, cancellationToken), user.CanSubmitExpenses, (await db.AccessForRoleAsync(user.Role, installation.Value, cancellationToken)).Keys, await HiddenOnPhoneAsync(user.Role, cancellationToken))));

            case ChangePasswordOutcome.Invalid:
                var errors = result.Errors!.ToDictionary(e => e.Key, e => new[] { e.Value });
                return ValidationProblem(new ValidationProblemDetails(errors));

            default:
                return Unauthorized();
        }
    }

    private Task<int?> EmployeeIdAsync(int userId, CancellationToken ct) =>
        db.Workers.AsNoTracking().Where(w => w.UserId == userId && w.Category == Data.Entities.WorkerCategories.Employee && w.IsActive)
            .Select(w => (int?)w.Id).FirstOrDefaultAsync(ct);

    private int? CurrentUserId()
    {
        var subject = User.FindFirstValue(JwtRegisteredClaimNames.Sub) ?? User.FindFirstValue(ClaimTypes.NameIdentifier);
        return int.TryParse(subject, out var userId) ? userId : null;
    }

    // Built by hand (not via ControllerBase.Problem) so the body has no per-request trace id and stays byte-identical.
    private ObjectResult Failure(int status, string title) =>
        new(new ProblemDetails { Status = status, Title = title })
        {
            StatusCode = status,
            ContentTypes = { "application/problem+json" },
        };

    private Task<List<string>?> HiddenOnPhoneAsync(string role, CancellationToken ct) =>
        db.Roles.AsNoTracking().Where(r => r.Name == role).Select(r => (List<string>?)r.HiddenOnPhone).SingleOrDefaultAsync(ct);
}
