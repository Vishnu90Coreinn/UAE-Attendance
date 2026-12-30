using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace HrPayroll.Api.Data.Configurations;

public class FinBankStatementConfiguration : IEntityTypeConfiguration<FinBankStatement>
{
    public void Configure(EntityTypeBuilder<FinBankStatement> builder)
    {
        builder.ToTable("FinBankStatements", t => t.HasCheckConstraint("CK_FinBankStatements_Month", "[Month] IS NULL OR ([Month] >= 1 AND [Month] <= 12)"));
        builder.HasOne(s => s.Account).WithMany().HasForeignKey(s => s.AccountId).OnDelete(DeleteBehavior.Restrict);
        // One current file for a period; the ones it replaced stay beside it.
        builder.HasIndex(s => new { s.AccountId, s.Year, s.Month }).IsUnique().HasFilter("[ReplacedUtc] IS NULL");
        builder.Property(s => s.StoredName).HasMaxLength(40).IsRequired();
        builder.Property(s => s.FileName).HasMaxLength(120).IsRequired();
        builder.Property(s => s.UploadedBy).HasMaxLength(100).IsRequired();
        builder.Property(s => s.UploadedUtc).HasColumnType("datetime2");
        builder.Property(s => s.ReplacedUtc).HasColumnType("datetime2");
    }
}
