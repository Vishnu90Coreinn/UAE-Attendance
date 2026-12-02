using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace HrPayroll.Api.Data.Configurations;

public class AuditLogConfiguration : IEntityTypeConfiguration<AuditLog>
{
    public void Configure(EntityTypeBuilder<AuditLog> builder)
    {
        builder.ToTable("AuditLogs", "audit");
        builder.Property(a => a.IpAddress).HasMaxLength(45);
        builder.Property(a => a.UserAgent).HasMaxLength(300);
        builder.Property(a => a.ActorRole).HasMaxLength(50);
        builder.Property(a => a.CorrelationId).HasMaxLength(64);
        builder.HasIndex(a => new { a.EntityType, a.EntityId });
        builder.Property(a => a.TimestampUtc).HasColumnType("datetime2");
        builder.Property(a => a.ActorUsername).HasMaxLength(50);
        builder.Property(a => a.Action).HasMaxLength(50).IsRequired();
        builder.Property(a => a.EntityType).HasMaxLength(50);
        builder.Property(a => a.EntityId).HasMaxLength(50);
        builder.Property(a => a.DetailsJson).HasColumnType("nvarchar(max)");

        builder.HasIndex(a => a.TimestampUtc);
    }
}

public class DataChangeConfiguration : IEntityTypeConfiguration<DataChange>
{
    public void Configure(EntityTypeBuilder<DataChange> builder)
    {
        builder.ToTable("DataChanges", "audit");
        builder.Property(c => c.TimestampUtc).HasColumnType("datetime2");
        builder.Property(c => c.ActorUsername).HasMaxLength(50);
        builder.Property(c => c.IpAddress).HasMaxLength(45);
        builder.Property(c => c.UserAgent).HasMaxLength(300);
        builder.Property(c => c.ActorRole).HasMaxLength(50);
        builder.Property(c => c.CorrelationId).HasMaxLength(64);
        builder.Property(c => c.Operation).HasMaxLength(10).IsRequired();
        builder.Property(c => c.EntityType).HasMaxLength(60).IsRequired();
        builder.Property(c => c.EntityId).HasMaxLength(100).IsRequired();
        builder.Property(c => c.ChangesJson).HasColumnType("nvarchar(max)").IsRequired();
        builder.HasIndex(c => c.TimestampUtc);
        builder.HasIndex(c => new { c.EntityType, c.EntityId });
        builder.HasIndex(c => c.CorrelationId);
    }
}
