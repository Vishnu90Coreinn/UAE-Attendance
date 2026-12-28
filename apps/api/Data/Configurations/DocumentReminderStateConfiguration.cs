using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace HrPayroll.Api.Data.Configurations;

public class DocumentReminderStateConfiguration : IEntityTypeConfiguration<DocumentReminderState>
{
    public void Configure(EntityTypeBuilder<DocumentReminderState> builder)
    {
        builder.ToTable("DocumentReminderState");
        builder.Property(s => s.Id).ValueGeneratedNever();
        builder.Property(s => s.SentThrough).HasColumnType("date");
    }
}
