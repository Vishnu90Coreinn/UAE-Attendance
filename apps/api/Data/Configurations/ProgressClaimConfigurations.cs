using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace HrPayroll.Api.Data.Configurations;

public sealed class ProgressLpoConfiguration : IEntityTypeConfiguration<ProgressLpo>
{
    public void Configure(EntityTypeBuilder<ProgressLpo> b)
    {
        b.ToTable(t => t.HasCheckConstraint("CK_ProgressLpos_Figures",
            "[LpoQty] > 0 AND [Rate] > 0 AND [Stage1Percent] > 0 AND [Stage1Percent] < 100 AND [DefaultWidth] > 0 AND [DefaultHeight] > 0"
            + " AND [OpeningQty1] >= 0 AND [OpeningQty2] >= 0 AND [FirstSequence] >= 1"
            + " AND [OpeningQty3] >= 0 AND [PartRate1] >= 0 AND [PartRate2] >= 0 AND [PartRate3] >= 0 AND [Unit] IN ('SQM', 'LM')"));
        b.Property(l => l.Unit).HasMaxLength(3).IsRequired().HasDefaultValue(ProgressUnits.SquareMetre);
        b.Property(l => l.Stage3Label).HasMaxLength(120).IsRequired().HasDefaultValue("");
        b.Property(l => l.PartRate1).HasPrecision(14, 2);
        b.Property(l => l.PartRate2).HasPrecision(14, 2);
        b.Property(l => l.PartRate3).HasPrecision(14, 2);
        b.Property(l => l.OpeningQty3).HasPrecision(14, 2);
        b.HasOne(l => l.Project).WithMany().HasForeignKey(l => l.ProjectId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(l => l.Client).WithMany().HasForeignKey(l => l.ClientId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(l => l.LpoNumber).IsUnique();
        b.Property(l => l.LpoNumber).HasMaxLength(80).IsRequired();
        b.Property(l => l.LpoDate).HasColumnType("date");
        b.Property(l => l.SectionTitle).HasMaxLength(80).IsRequired();
        b.Property(l => l.Scope).HasMaxLength(120).IsRequired();
        b.Property(l => l.LpoQty).HasPrecision(14, 2);
        b.Property(l => l.Rate).HasPrecision(14, 2);
        b.Property(l => l.Stage1Label).HasMaxLength(120).IsRequired();
        b.Property(l => l.Stage1Percent).HasPrecision(5, 2);
        b.Property(l => l.Stage2Label).HasMaxLength(120).IsRequired();
        b.Property(l => l.Reviewer).HasMaxLength(120).IsRequired();
        b.Property(l => l.OpeningQty1).HasPrecision(14, 2);
        b.Property(l => l.OpeningQty2).HasPrecision(14, 2);
        b.Property(l => l.FirstSequence).HasDefaultValue(1);
        b.Property(l => l.FloorsJson).IsRequired().HasDefaultValue("[]");
        b.Property(l => l.CreatedBy).HasMaxLength(50).IsRequired();
        b.Property(l => l.CreatedUtc).HasColumnType("datetime2");
        b.Property(l => l.UpdatedUtc).HasColumnType("datetime2");
    }
}

public sealed class ProgressItemTypeConfiguration : IEntityTypeConfiguration<ProgressItemType>
{
    public void Configure(EntityTypeBuilder<ProgressItemType> b)
    {
        b.ToTable(t => t.HasCheckConstraint("CK_ProgressItemTypes_Size", "[Width] > 0 AND [Height] > 0 AND [PerFloor] >= 1"));
        b.HasOne(i => i.Lpo).WithMany(l => l.ItemTypes).HasForeignKey(i => i.LpoId).OnDelete(DeleteBehavior.Cascade);
        b.HasIndex(i => new { i.LpoId, i.Code }).IsUnique();
        b.Property(i => i.Code).HasMaxLength(20).IsRequired();
        b.Property(i => i.PerFloor).HasDefaultValue(1);
    }
}

public sealed class ProgressClaimConfiguration : IEntityTypeConfiguration<ProgressClaim>
{
    public void Configure(EntityTypeBuilder<ProgressClaim> b)
    {
        b.ToTable(t => t.HasCheckConstraint("CK_ProgressClaims_Certified", "([CertifiedQty1] IS NULL OR [CertifiedQty1] >= 0) AND ([CertifiedQty2] IS NULL OR [CertifiedQty2] >= 0)"
            + " AND ([CertifiedQty3] IS NULL OR [CertifiedQty3] >= 0)"));
        b.Property(c => c.CertifiedQty3).HasPrecision(14, 2);
        b.HasOne(c => c.Lpo).WithMany(l => l.Claims).HasForeignKey(c => c.LpoId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(c => c.Invoice).WithMany().HasForeignKey(c => c.InvoiceId).OnDelete(DeleteBehavior.SetNull);
        b.HasIndex(c => new { c.LpoId, c.Sequence }).IsUnique();
        b.Property(c => c.Status).HasMaxLength(12).IsRequired();
        b.Property(c => c.ReservedInvoiceNumber).HasMaxLength(40);
        b.Property(c => c.ClaimDate).HasColumnType("date");
        b.Property(c => c.ClaimMonth).HasColumnType("date");
        b.Property(c => c.SnapshotJson).HasColumnType("nvarchar(max)");
        b.Property(c => c.SubmittedBy).HasMaxLength(50);
        b.Property(c => c.SubmittedUtc).HasColumnType("datetime2");
        b.Property(c => c.PcRef).HasMaxLength(80).IsRequired();
        b.Property(c => c.CertifiedDate).HasColumnType("date");
        b.Property(c => c.CertifiedQty1).HasPrecision(14, 2);
        b.Property(c => c.CertifiedQty2).HasPrecision(14, 2);
        b.Property(c => c.CertifiedBy).HasMaxLength(50);
        b.Property(c => c.CertifiedUtc).HasColumnType("datetime2");
        b.Property(c => c.CreatedBy).HasMaxLength(50).IsRequired();
        b.Property(c => c.CreatedUtc).HasColumnType("datetime2");
        b.Property(c => c.UpdatedUtc).HasColumnType("datetime2");
    }
}

public sealed class ProgressClaimLineConfiguration : IEntityTypeConfiguration<ProgressClaimLine>
{
    public void Configure(EntityTypeBuilder<ProgressClaimLine> b)
    {
        b.ToTable(t => t.HasCheckConstraint("CK_ProgressClaimLines_Figures", "[AlignedQty] >= 0 AND [InstalledQty] >= 0 AND (([Width] > 0 AND [Height] > 0) OR ([Width] = 0 AND [Height] = 0))"
            + " AND [Metres1] >= 0 AND [Metres2] >= 0 AND [Metres3] >= 0"));
        b.Property(l => l.Metres1).HasPrecision(14, 2);
        b.Property(l => l.Metres2).HasPrecision(14, 2);
        b.Property(l => l.Metres3).HasPrecision(14, 2);
        b.HasOne(l => l.Claim).WithMany(c => c.Lines).HasForeignKey(l => l.ClaimId).OnDelete(DeleteBehavior.Cascade);
        b.HasIndex(l => new { l.ClaimId, l.Floor, l.ItemCode }).IsUnique();
        b.Property(l => l.Floor).HasMaxLength(60).IsRequired();
        b.Property(l => l.ItemCode).HasMaxLength(20).IsRequired();
    }
}
