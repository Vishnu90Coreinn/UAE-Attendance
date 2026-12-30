using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Tests.Helpers;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>The Workers table itself: constraints, column definitions and defaults (checked straight in SQL Server).</summary>
public class WorkerConstraintTests(TestDatabase database) : IClassFixture<TestDatabase>
{
    private AppDbContext NewContext() => TestUsers.NewContext(database.ConnectionString);

    private static Worker NewWorker(string? code = null, decimal rate = 12.5m) => new()
    {
        WorkerCode = code ?? TestWorkers.UniqueCode(),
        FullName = "Test Worker",
        Designation = "Glass Installer",
        HourlyRate = rate,
    };

    private async Task<List<Dictionary<string, object?>>> QueryAsync(string sql)
    {
        await using var connection = new SqlConnection(database.ConnectionString);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = sql;
        await using var reader = await command.ExecuteReaderAsync();
        var rows = new List<Dictionary<string, object?>>();
        while (await reader.ReadAsync())
        {
            var row = new Dictionary<string, object?>();
            for (var i = 0; i < reader.FieldCount; i++)
            {
                row[reader.GetName(i)] = reader.IsDBNull(i) ? null : reader.GetValue(i);
            }

            rows.Add(row);
        }

        return rows;
    }

    // --- rate ----------------------------------------------------------------------------------------------

    [Theory]
    [InlineData("0")]
    [InlineData("-1")]
    [InlineData("-0.01")]
    public async Task HourlyRate_ZeroOrNegative_IsRejectedByTheDatabase(string rate)
    {
        await using var db = NewContext();
        db.Workers.Add(NewWorker(rate: decimal.Parse(rate, System.Globalization.CultureInfo.InvariantCulture)));

        var exception = await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());

        var sql = Assert.IsType<SqlException>(exception.InnerException);
        Assert.Equal(547, sql.Number);
        Assert.Contains("CK_Workers_HourlyRate", sql.Message);
    }

    [Theory]
    [InlineData("0.01")]
    [InlineData("12.5")]
    [InlineData("999.99")]
    public async Task HourlyRate_Positive_IsAccepted(string rate)
    {
        await using var db = NewContext();
        db.Workers.Add(NewWorker(rate: decimal.Parse(rate, System.Globalization.CultureInfo.InvariantCulture)));

        await db.SaveChangesAsync();
    }

    // --- overtime rate -------------------------------------------------------------------------------------

    private async Task<int> InsertWorkerAsync() => (await TestWorkers.CreateAsync(database.ConnectionString)).Id;

    [Theory]
    [InlineData("-0.01")]
    [InlineData("-1")]
    [InlineData("-999.99")]
    public async Task OvertimeRate_Negative_IsRejectedByTheDatabase(string rate)
    {
        var id = await InsertWorkerAsync();

        var exception = await Assert.ThrowsAsync<SqlException>(() => TestWorkers.SetOvertimeRateAsync(
            database.ConnectionString, id, decimal.Parse(rate, System.Globalization.CultureInfo.InvariantCulture)));

        Assert.Equal(547, exception.Number);
        Assert.Contains("CK_Workers_OvertimeRate", exception.Message);
        Assert.Null(await TestWorkers.ReadOvertimeRateAsync(database.ConnectionString, id));
    }

    [Fact]
    public async Task OvertimeRate_Negative_IsRejectedOnInsertToo()
    {
        await using var connection = new SqlConnection(database.ConnectionString);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText =
            "INSERT INTO Workers (WorkerCode, FullName, Designation, HourlyRate, OvertimeRate, IsActive, CreatedUtc, UpdatedUtc) " +
            "VALUES (@code, 'N', 'D', 10, -1, 1, SYSUTCDATETIME(), SYSUTCDATETIME())";
        command.Parameters.AddWithValue("@code", TestWorkers.UniqueCode());

        var exception = await Assert.ThrowsAsync<SqlException>(() => command.ExecuteNonQueryAsync());

        Assert.Equal(547, exception.Number);
        Assert.Contains("CK_Workers_OvertimeRate", exception.Message);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("0")]
    [InlineData("0.01")]
    [InlineData("2.22")]
    [InlineData("999.99")]
    public async Task OvertimeRate_NullZeroOrPositive_IsAccepted_AndRoundTrips(string? rate)
    {
        var id = await InsertWorkerAsync();
        decimal? value = rate is null ? null : decimal.Parse(rate, System.Globalization.CultureInfo.InvariantCulture);

        await TestWorkers.SetOvertimeRateAsync(database.ConnectionString, id, value);

        Assert.Equal(value, await TestWorkers.ReadOvertimeRateAsync(database.ConnectionString, id));
    }

    [Fact]
    public async Task OvertimeRate_DefaultsToNull_ForAWorkerSavedWithoutOne()
    {
        var id = await InsertWorkerAsync();

        Assert.Null(await TestWorkers.ReadOvertimeRateAsync(database.ConnectionString, id));
    }

    // --- code ----------------------------------------------------------------------------------------------

    [Fact]
    public async Task WorkerCode_IsUniqueCaseInsensitively()
    {
        var code = $"Dup{Guid.NewGuid():N}"[..15];
        await using (var db = NewContext())
        {
            db.Workers.Add(NewWorker(code));
            await db.SaveChangesAsync();
        }

        await using var second = NewContext();
        second.Workers.Add(NewWorker(code.ToUpperInvariant()));

        var exception = await Assert.ThrowsAsync<DbUpdateException>(() => second.SaveChangesAsync());
        var sql = Assert.IsType<SqlException>(exception.InnerException);
        Assert.Contains(sql.Number, new[] { 2601, 2627 });
    }

    [Fact]
    public async Task WorkerCode_DifferentCodes_AreAccepted()
    {
        await using var db = NewContext();
        db.Workers.AddRange(NewWorker(), NewWorker());

        await db.SaveChangesAsync();
    }

    // --- round trip and defaults ---------------------------------------------------------------------------

    [Fact]
    public async Task Worker_RoundTripsWithDefaults()
    {
        var code = $"Round{Guid.NewGuid():N}"[..15];
        await using (var db = NewContext())
        {
            db.Workers.Add(NewWorker(code, 12.5m));
            await db.SaveChangesAsync();
        }

        await using var read = NewContext();
        var worker = await read.Workers.SingleAsync(w => w.WorkerCode == code.ToUpperInvariant());

        Assert.True(worker.Id > 0);
        Assert.Equal(code, worker.WorkerCode);
        Assert.Equal("Test Worker", worker.FullName);
        Assert.Equal("Glass Installer", worker.Designation);
        Assert.Equal(12.5m, worker.HourlyRate);
        Assert.True(worker.IsActive);
        Assert.True(worker.CreatedUtc > DateTime.UtcNow.AddMinutes(-1) && worker.CreatedUtc < DateTime.UtcNow.AddMinutes(1));
        Assert.True(worker.UpdatedUtc > DateTime.UtcNow.AddMinutes(-1) && worker.UpdatedUtc < DateTime.UtcNow.AddMinutes(1));
    }

    [Fact]
    public async Task Worker_CanBeSavedInactive()
    {
        var code = $"Off{Guid.NewGuid():N}"[..15];
        await using (var db = NewContext())
        {
            var worker = NewWorker(code);
            worker.IsActive = false;
            db.Workers.Add(worker);
            await db.SaveChangesAsync();
        }

        await using var read = NewContext();
        Assert.False((await read.Workers.SingleAsync(w => w.WorkerCode == code)).IsActive);
    }

    // --- column definitions --------------------------------------------------------------------------------

    [Fact]
    public async Task WorkersTable_HasTheDocumentedColumns()
    {
        var columns = (await QueryAsync(
            "SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, NUMERIC_PRECISION, NUMERIC_SCALE, IS_NULLABLE, COLLATION_NAME " +
            "FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'Workers'"))
            .ToDictionary(r => (string)r["COLUMN_NAME"]!);

        Assert.Equal(
            new[] { "BadgeIssued", "BankAccountNumber", "BankName", "BasicSalary", "CardNumber", "Category", "ContractSigned", "CreatedUtc", "Department", "Designation", "Email", "EmergencyContact", "EmiratesId", "EmiratesIdExpiry", "EmiratesIdIssue", "ExchangeAccountNumber", "ExchangeName", "FullName", "HourlyRate", "HousingAllowance", "Iban", "Id", "IsActive", "JoinDate", "LabourCardExpiry", "LabourCardNumber", "MonthlySalary", "Nationality", "Notes", "OtherAllowance", "OvertimeRate", "PassportExpiry", "PassportNumber", "Phone", "SafetyGearIssued", "SiteOrientationDone", "TransportAllowance", "UpdatedUtc", "UserId", "VisaExpiry", "VisaIssue", "VisaMedicalCleared", "WorkerCode", "WorkLocation", "WpsRegistered" },
            columns.Keys.Order().ToArray());

        Assert.Equal("nvarchar", columns["WorkerCode"]["DATA_TYPE"]);
        Assert.Equal(20, columns["WorkerCode"]["CHARACTER_MAXIMUM_LENGTH"]);
        Assert.Equal("SQL_Latin1_General_CP1_CI_AS", columns["WorkerCode"]["COLLATION_NAME"]);
        Assert.Equal("nvarchar", columns["FullName"]["DATA_TYPE"]);
        Assert.Equal(120, columns["FullName"]["CHARACTER_MAXIMUM_LENGTH"]);
        Assert.Equal("nvarchar", columns["Designation"]["DATA_TYPE"]);
        Assert.Equal(80, columns["Designation"]["CHARACTER_MAXIMUM_LENGTH"]);
        Assert.Equal("decimal", columns["HourlyRate"]["DATA_TYPE"]);
        Assert.Equal((byte)9, columns["HourlyRate"]["NUMERIC_PRECISION"]);
        Assert.Equal(2, columns["HourlyRate"]["NUMERIC_SCALE"]);
        Assert.Equal("decimal", columns["OvertimeRate"]["DATA_TYPE"]);
        Assert.Equal((byte)9, columns["OvertimeRate"]["NUMERIC_PRECISION"]);
        Assert.Equal(2, columns["OvertimeRate"]["NUMERIC_SCALE"]);
        Assert.Equal("YES", columns["OvertimeRate"]["IS_NULLABLE"]);
        Assert.Equal("bit", columns["IsActive"]["DATA_TYPE"]);
        Assert.Equal("date", columns["JoinDate"]["DATA_TYPE"]);
        Assert.Equal("YES", columns["JoinDate"]["IS_NULLABLE"]);
        Assert.Equal("datetime2", columns["CreatedUtc"]["DATA_TYPE"]);
        Assert.Equal("datetime2", columns["UpdatedUtc"]["DATA_TYPE"]);
        Assert.All(columns.Where(c => c.Key is not ("OvertimeRate" or "JoinDate" or "Department" or "EmiratesId" or "EmiratesIdIssue" or "EmiratesIdExpiry" or "PassportExpiry" or "VisaIssue" or "VisaExpiry" or "LabourCardNumber" or "LabourCardExpiry" or "PassportNumber" or "Phone" or "Email" or "EmergencyContact" or "WorkLocation" or "Notes" or "Nationality" or "BankName" or "BankAccountNumber" or "Iban" or "ExchangeName" or "CardNumber" or "ExchangeAccountNumber" or "BasicSalary" or "UserId")).Select(c => c.Value), column => Assert.Equal("NO", column["IS_NULLABLE"]));
    }

    [Fact]
    public async Task WorkersTable_HasTheRateChecksAndTheUniqueCodeIndex()
    {
        var checks = (await QueryAsync(
            "SELECT cc.name, cc.definition FROM sys.check_constraints cc WHERE cc.parent_object_id = OBJECT_ID('Workers')"))
            .ToDictionary(c => (string)c["name"]!, c => (string)c["definition"]!);
        Assert.Equal(["CK_Workers_Allowances", "CK_Workers_Category", "CK_Workers_HourlyRate", "CK_Workers_OvertimeRate"], checks.Keys.Order().ToArray());
        Assert.Contains("HourlyRate", checks["CK_Workers_HourlyRate"]);
        Assert.Contains("OvertimeRate", checks["CK_Workers_OvertimeRate"]);

        var indexes = await QueryAsync(
            "SELECT i.name, i.is_unique, c.name AS column_name FROM sys.indexes i " +
            "JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id " +
            "JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id " +
            "WHERE i.object_id = OBJECT_ID('Workers') AND i.is_primary_key = 0");
        var index = Assert.Single(indexes, i => (string)i["column_name"]! == "WorkerCode");
        Assert.Equal(true, index["is_unique"]);
        Assert.Equal(["Category", "UserId", "WorkerCode"], indexes.Select(i => (string)i["column_name"]!).Order().ToArray());
    }
}
