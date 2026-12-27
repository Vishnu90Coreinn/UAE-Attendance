using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace HrPayroll.Api.Data.Configurations;

public class UserConfiguration : IEntityTypeConfiguration<User>
{
    public const string CaseInsensitiveCollation = "SQL_Latin1_General_CP1_CI_AS";

    public void Configure(EntityTypeBuilder<User> builder)
    {
        builder.Property(u => u.Username).HasMaxLength(50).UseCollation(CaseInsensitiveCollation).IsRequired();
        builder.HasIndex(u => u.Username).IsUnique();

        builder.Property(u => u.Email).HasMaxLength(120).UseCollation(CaseInsensitiveCollation);
        builder.HasIndex(u => u.Email).IsUnique().HasFilter("[Email] IS NOT NULL");

        builder.Property(u => u.PasswordHash).HasMaxLength(256).IsRequired();
        // The AllowCustomRoles migration also makes this a foreign key to Roles.Name (renames cascade), which EF cannot express
        // without making the name a key of the role.
        builder.Property(u => u.Role).HasMaxLength(50).UseCollation(CaseInsensitiveCollation).IsRequired();
        builder.Property(u => u.IsActive).HasDefaultValue(true);
        builder.Property(u => u.CanSubmitExpenses).HasDefaultValue(false);
        builder.Property(u => u.MustChangePassword).HasDefaultValue(false);
        builder.Property(u => u.FailedLoginCount).HasDefaultValue(0);
        builder.Property(u => u.CreatedUtc).HasColumnType("datetime2");
        builder.Property(u => u.LastSignInUtc).HasColumnType("datetime2");
        builder.Property(u => u.LockoutEndUtc).HasColumnType("datetime2");
        builder.Property(u => u.UsernameSignInNoticeUtc).HasColumnType("datetime2");
    }
}
