using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace HrPayroll.Api.Data.Configurations;

public sealed class StaffPayrollPeriodConfiguration : IEntityTypeConfiguration<StaffPayrollPeriod>
{
    public void Configure(EntityTypeBuilder<StaffPayrollPeriod> builder)
    {
        builder.Property(p => p.SummaryJson).IsRequired();
        builder.Property(p => p.FinalisedBy).HasMaxLength(50).IsRequired();
        builder.Property(p => p.FinalisedUtc).HasColumnType("datetime2");
        builder.HasIndex(p => new { p.Year, p.Month }).IsUnique();
    }
}

public sealed class SalaryPaymentConfiguration : IEntityTypeConfiguration<SalaryPayment>
{
    public void Configure(EntityTypeBuilder<SalaryPayment> builder)
    {
        builder.Property(p => p.Category).HasMaxLength(10).IsRequired();
        builder.Property(p => p.Method).HasMaxLength(4).IsRequired();
        builder.Property(p => p.NetPaid).HasPrecision(18, 2);
        builder.Property(p => p.AdvanceRecovered).HasPrecision(18, 2);
        builder.Property(p => p.PaidDate).HasColumnType("date");
        builder.Property(p => p.CreatedBy).HasMaxLength(50).IsRequired();
        builder.Property(p => p.CreatedUtc).HasColumnType("datetime2");
        builder.Property(p => p.VoidedBy).HasMaxLength(50);
        builder.Property(p => p.VoidedUtc).HasColumnType("datetime2");
        builder.Property(p => p.VoidReason).HasMaxLength(300);
        builder.HasOne(p => p.Worker).WithMany().HasForeignKey(p => p.WorkerId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<FinEntry>().WithMany().HasForeignKey(p => p.FinEntryId).OnDelete(DeleteBehavior.Restrict);
        // The database itself refuses a second payment of the same person's month.
        builder.HasIndex(p => new { p.Year, p.Month, p.WorkerId }).IsUnique().HasFilter("[VoidedUtc] IS NULL");
    }
}
