using System.Security.Claims;
using System.Text;
using HrPayroll.Api.Data.Entities;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace HrPayroll.Api.Auth;

/// <summary>
/// Permission to download one backup file, kept in a cookie so the browser can fetch (and resume) it by itself. It has its
/// own audience, so it is not a sign-in token and the rest of the API refuses it.
/// </summary>
public sealed class BackupTicket(IOptions<JwtOptions> options, TimeProvider time)
{
    public const string CookieName = "backup-ticket";
    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(2);
    private const string Audience = "backup-download";
    private const string FileClaim = "file";

    public string Create(User user, string file)
    {
        var now = time.GetUtcNow().UtcDateTime;
        return new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Subject = new ClaimsIdentity(
            [
                new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString(System.Globalization.CultureInfo.InvariantCulture)),
                new Claim(JwtTokenService.SecurityStampClaim, user.SecurityStamp.ToString(System.Globalization.CultureInfo.InvariantCulture)),
                new Claim(FileClaim, file),
            ]),
            Issuer = options.Value.Issuer,
            Audience = Audience,
            IssuedAt = now,
            NotBefore = now,
            Expires = now.Add(Lifetime),
            SigningCredentials = new SigningCredentials(Key, SecurityAlgorithms.HmacSha256),
        });
    }

    /// <summary>Who the ticket was given to, if it is genuine, unexpired and for this file.</summary>
    public async Task<(int UserId, int Stamp)?> ReadAsync(string? ticket, string file)
    {
        if (string.IsNullOrEmpty(ticket)) return null;
        var result = await new JsonWebTokenHandler().ValidateTokenAsync(ticket, new TokenValidationParameters
        {
            ValidIssuer = options.Value.Issuer,
            ValidAudience = Audience,
            IssuerSigningKey = Key,
            ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
            LifetimeValidator = (_, expires, _, _) => expires > time.GetUtcNow().UtcDateTime,
        });
        string? Claim(string name) => result.Claims.TryGetValue(name, out var value) ? value as string : null;
        if (!result.IsValid || Claim(FileClaim) != file) return null;
        return int.TryParse(Claim(JwtRegisteredClaimNames.Sub), out var id)
            && int.TryParse(Claim(JwtTokenService.SecurityStampClaim), out var stamp)
            ? (id, stamp) : null;
    }

    private SymmetricSecurityKey Key => new(Encoding.UTF8.GetBytes(options.Value.Key));
}
