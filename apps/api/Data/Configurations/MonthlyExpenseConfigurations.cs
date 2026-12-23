using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace HrPayroll.Api.Data.Configurations;

public sealed class MonthlyExpenseSheetConfiguration : IEntityTypeConfiguration<MonthlyExpenseSheet>
{
    public void Configure(EntityTypeBuilder<MonthlyExpenseSheet> builder)
    {
        builder.Property(s => s.UpdatedBy).HasMaxLength(50).IsRequired();
        builder.Property(s => s.UpdatedUtc).HasColumnType("datetime2");
        builder.HasIndex(s => new { s.Year, s.Month }).IsUnique();
        builder.HasMany(s => s.Lines).WithOne().HasForeignKey(l => l.SheetId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class MonthlyExpenseLineConfiguration : IEntityTypeConfiguration<MonthlyExpenseLine>
{
    public void Configure(EntityTypeBuilder<MonthlyExpenseLine> builder)
    {
        builder.Property(l => l.Name).HasMaxLength(100).IsRequired();
        builder.Property(l => l.Note).HasMaxLength(200).IsRequired();
        builder.Property(l => l.Amount).HasPrecision(18, 2);
        builder.HasMany(l => l.Items).WithOne().HasForeignKey(i => i.LineId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class MonthlyExpenseItemConfiguration : IEntityTypeConfiguration<MonthlyExpenseItem>
{
    public void Configure(EntityTypeBuilder<MonthlyExpenseItem> builder)
    {
        builder.Property(i => i.Name).HasMaxLength(100).IsRequired();
        builder.Property(i => i.Reference).HasMaxLength(50).IsRequired();
        builder.Property(i => i.Amount).HasPrecision(18, 2);
    }
}
