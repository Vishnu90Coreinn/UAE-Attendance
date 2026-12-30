using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace HrPayroll.Api.Data.Configurations;

public class WorkerDocumentFileConfiguration : IEntityTypeConfiguration<WorkerDocumentFile>
{
    public void Configure(EntityTypeBuilder<WorkerDocumentFile> builder)
    {
        builder.ToTable("WorkerDocumentFiles", t => t.HasCheckConstraint("CK_WorkerDocumentFiles_Type", "[Type] IN ('Passport', 'Visa', 'EmiratesId', 'LabourCard')"));
        builder.HasOne(f => f.Worker).WithMany().HasForeignKey(f => f.WorkerId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(f => new { f.WorkerId, f.Type });
        builder.Property(f => f.Type).HasMaxLength(12).IsRequired();
        builder.Property(f => f.StoredName).HasMaxLength(40).IsRequired();
        builder.Property(f => f.FileName).HasMaxLength(120).IsRequired();
        builder.Property(f => f.ContentType).HasMaxLength(40).IsRequired();
        builder.Property(f => f.UploadedBy).HasMaxLength(100).IsRequired();
        builder.Property(f => f.UploadedUtc).HasColumnType("datetime2");
        builder.Property(f => f.ReplacedUtc).HasColumnType("datetime2");
    }
}
