using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace HrPayroll.Api.Data.Configurations;

public class WorkerConfiguration : IEntityTypeConfiguration<Worker>
{
    public void Configure(EntityTypeBuilder<Worker> builder)
    {
        builder.ToTable(t =>
        {
            t.HasCheckConstraint("CK_Workers_HourlyRate", "[HourlyRate] > 0");
            t.HasCheckConstraint("CK_Workers_Allowances", "[HousingAllowance] >= 0 AND [TransportAllowance] >= 0 AND [OtherAllowance] >= 0");
            t.HasCheckConstraint("CK_Workers_Category", "[Category] IN ('Worker', 'Employee')");
            t.HasCheckConstraint("CK_Workers_OvertimeRate", "[OvertimeRate] IS NULL OR [OvertimeRate] >= 0");
        });

        builder.Property(w => w.WorkerCode).HasMaxLength(20).UseCollation(UserConfiguration.CaseInsensitiveCollation).IsRequired();
        builder.HasIndex(w => w.WorkerCode).IsUnique();

        builder.Property(w => w.FullName).HasMaxLength(120).IsRequired();
        builder.Property(w => w.Designation).HasMaxLength(80).IsRequired();
        builder.Property(w => w.HourlyRate).HasPrecision(9, 2);
        builder.Property(w => w.MonthlySalary).HasPrecision(10, 2);
        builder.Property(w => w.OvertimeRate).HasPrecision(9, 2);
        builder.Property(w => w.IsActive).HasDefaultValue(true);
        builder.Property(w => w.Category).HasMaxLength(12).HasDefaultValue(WorkerCategories.Worker).IsRequired();
        builder.HasIndex(w => w.Category);
        builder.HasOne(w => w.User).WithMany().HasForeignKey(w => w.UserId).OnDelete(DeleteBehavior.SetNull);
        builder.HasIndex(w => w.UserId).IsUnique().HasFilter("[UserId] IS NOT NULL");
        builder.Property(w => w.JoinDate).HasColumnType("date");
        builder.Property(w => w.EmiratesIdIssue).HasColumnType("date");
        builder.Property(w => w.EmiratesIdExpiry).HasColumnType("date");
        builder.Property(w => w.PassportExpiry).HasColumnType("date");
        builder.Property(w => w.VisaIssue).HasColumnType("date");
        builder.Property(w => w.VisaExpiry).HasColumnType("date");
        builder.Property(w => w.LabourCardExpiry).HasColumnType("date");
        builder.Property(w => w.LabourCardNumber).HasMaxLength(25);
        builder.Property(w => w.Department).HasMaxLength(80);
        builder.Property(w => w.EmiratesId).HasMaxLength(25);
        builder.Property(w => w.PassportNumber).HasMaxLength(20);
        builder.Property(w => w.Phone).HasMaxLength(25);
        builder.Property(w => w.Email).HasMaxLength(120);
        builder.Property(w => w.EmergencyContact).HasMaxLength(150);
        builder.Property(w => w.WorkLocation).HasMaxLength(120);
        builder.Property(w => w.Notes).HasMaxLength(1000);
        builder.Property(w => w.Nationality).HasMaxLength(60);
        builder.Property(w => w.BasicSalary).HasPrecision(9, 2);
        builder.Property(w => w.HousingAllowance).HasPrecision(9, 2).HasDefaultValue(0m);
        builder.Property(w => w.TransportAllowance).HasPrecision(9, 2).HasDefaultValue(0m);
        builder.Property(w => w.OtherAllowance).HasPrecision(9, 2).HasDefaultValue(0m);
        builder.Property(w => w.BankName).HasMaxLength(80);
        builder.Property(w => w.BankAccountNumber).HasMaxLength(40);
        builder.Property(w => w.Iban).HasMaxLength(40);
        builder.Property(w => w.ExchangeName).HasMaxLength(80);
        builder.Property(w => w.CardNumber).HasMaxLength(40);
        builder.Property(w => w.ExchangeAccountNumber).HasMaxLength(40);
        builder.Property(w => w.ContractSigned).HasDefaultValue(false);
        builder.Property(w => w.VisaMedicalCleared).HasDefaultValue(false);
        builder.Property(w => w.SafetyGearIssued).HasDefaultValue(false);
        builder.Property(w => w.SiteOrientationDone).HasDefaultValue(false);
        builder.Property(w => w.WpsRegistered).HasDefaultValue(false);
        builder.Property(w => w.BadgeIssued).HasDefaultValue(false);
        builder.Property(w => w.CreatedUtc).HasColumnType("datetime2");
        builder.Property(w => w.UpdatedUtc).HasColumnType("datetime2");
    }
}
