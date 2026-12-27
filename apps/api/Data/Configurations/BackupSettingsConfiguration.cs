using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace HrPayroll.Api.Data.Configurations;

public class BackupSettingsConfiguration : IEntityTypeConfiguration<BackupSettings>
{
    public void Configure(EntityTypeBuilder<BackupSettings> builder)
    {
        builder.ToTable("BackupSettings");
        builder.Property(s => s.Id).ValueGeneratedNever();
        builder.Property(s => s.Folder).HasMaxLength(BackupSettings.FolderMaxLength);
        builder.Property(s => s.Frequency).HasMaxLength(10);
        builder.Property(s => s.Contents).HasMaxLength(10);
        builder.Property(s => s.Time).HasColumnType("time(0)");
        builder.Property(s => s.LastRunFile).HasMaxLength(200);
        builder.Property(s => s.LastRunError).HasMaxLength(1000);
    }
}
