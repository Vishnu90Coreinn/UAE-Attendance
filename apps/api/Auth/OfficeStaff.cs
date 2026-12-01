using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;

namespace HrPayroll.Api.Auth;

public static class OfficeStaff
{
    /// <summary>
    /// Active logins that may hold petty cash or be allowed to submit expenses: everyone except the Administrator and
    /// Managers, who use Finance itself, and accounts that can never save anything.
    /// </summary>
    public static IQueryable<User> OfficeStaffUsers(this AppDbContext db) =>
        db.Users.Where(u => u.IsActive && u.Role != Roles.Administrator && u.Role != Roles.Manager
            && !db.Roles.Any(r => r.Name == u.Role && r.IsReadOnly));
}
