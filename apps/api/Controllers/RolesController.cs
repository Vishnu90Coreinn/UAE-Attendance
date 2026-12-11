using System.Security.Claims;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace HrPayroll.Api.Controllers;

[ApiController]
[Route("api/roles")]
public sealed class RolesController(RoleService roles, IOptions<InstallationOptions> installation) : ControllerBase
{
    [HttpGet]
    [RequirePermission(Permissions.RolesAccess.Manage)]
    public async Task<ActionResult<List<RoleResponse>>> List(CancellationToken ct) => Ok(await roles.ListAsync(Actor, ct));

    [HttpGet("catalogue")]
    [RequirePermission(Permissions.RolesAccess.Manage)]
    public ActionResult<List<PermissionResponse>> Catalogue() => Ok(RoleService.Catalogue(installation.Value));

    /// <summary>The role names the caller may give an account, for the User Manager.</summary>
    [HttpGet("assignable")]
    [RequirePermission(Permissions.Users.View)]
    public async Task<ActionResult<List<string>>> Assignable(CancellationToken ct) =>
        Ok(await roles.AssignableAsync(User.IsInRole(Roles.Administrator), ct));

    [HttpPost]
    [RequirePermission(Permissions.RolesAccess.Manage)]
    public async Task<IActionResult> Create(SaveRoleRequest request, CancellationToken ct) => Map(await roles.CreateAsync(request, Actor, ct));

    [HttpPut("{id:int}")]
    [RequirePermission(Permissions.RolesAccess.Manage)]
    public async Task<IActionResult> Update(int id, SaveRoleRequest request, CancellationToken ct) => Map(await roles.UpdateAsync(id, request, Actor, ct));

    [HttpDelete("{id:int}")]
    [RequirePermission(Permissions.RolesAccess.Manage)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct) => Map(await roles.DeleteAsync(id, Actor, ct));

    private RoleActor Actor => new(User.Identity!.Name!, User.FindFirstValue(ClaimTypes.Role)!,
        User.FindAll(PermissionClaims.Type).Select(c => c.Value).ToHashSet());

    private IActionResult Map(RoleResult result) => result.Status switch
    {
        200 => Ok(result.Role),
        201 => StatusCode(201, result.Role),
        204 => NoContent(),
        400 => ValidationProblem(new ValidationProblemDetails(result.Errors!)),
        _ => Problem(statusCode: result.Status, title: result.Message),
    };
}
