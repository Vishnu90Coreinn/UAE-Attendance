using System.Globalization;
using System.Reflection;
using System.Text.Json;
using HrPayroll.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services;

/// <summary>
/// Puts names beside the ids in the details of a page of log rows: "WorkerId 3" is also "Ali Hassan (W-003)". The names are
/// today's, looked up as the log is read; what was recorded is not touched.
/// </summary>
internal static class AuditNames
{
    private static readonly string[] Naming = ["FullName", "Username", "Name", "Number", "EntryNo", "BillNo", "TransferNo", "Code"];

    public static async Task FillAsync(AppDbContext db, IReadOnlyList<AuditRow> rows, CancellationToken ct)
    {
        var wanted = new List<(AuditRow Row, string Field, Type Target, int Id)>();
        foreach (var row in rows)
        {
            foreach (var (field, id) in Ids(row))
            {
                if (Target(db, row.EntityType, field) is { } target) wanted.Add((row, field, target, id));
            }
        }

        foreach (var group in wanted.GroupBy(w => w.Target))
        {
            var load = typeof(AuditNames).GetMethod(nameof(LoadAsync), BindingFlags.NonPublic | BindingFlags.Static)!.MakeGenericMethod(group.Key);
            var names = await (Task<Dictionary<int, string>>)load.Invoke(null, [db, group.Select(w => w.Id).Distinct().ToList(), ct])!;
            foreach (var (row, field, _, id) in group)
            {
                if (!names.TryGetValue(id, out var name)) continue;
                row.Names ??= [];
                if (!row.Names.TryGetValue(field, out var found)) row.Names[field] = found = [];
                found[id.ToString(CultureInfo.InvariantCulture)] = name;
            }
        }
    }

    /// <summary>Every whole number in the details, with the field it sits under.</summary>
    private static IEnumerable<(string Field, int Id)> Ids(AuditRow row)
    {
        if (row.DetailsJson is null) yield break;
        JsonDocument document;
        try { document = JsonDocument.Parse(row.DetailsJson); }
        catch (JsonException) { yield break; }

        using (document)
        {
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object) yield break;
            // A data change keeps its fields under "subject" and "changes"; an event keeps them at the top.
            var sections = row.Source == AuditSources.Change
                ? root.EnumerateObject().Where(p => p.Value.ValueKind == JsonValueKind.Object).SelectMany(p => p.Value.EnumerateObject())
                : root.EnumerateObject();
            foreach (var property in sections)
            {
                var value = property.Value;
                IEnumerable<JsonElement> values = value.ValueKind switch
                {
                    JsonValueKind.Array => value.EnumerateArray(),
                    JsonValueKind.Object => value.EnumerateObject().Select(p => p.Value), // {"old": 1, "new": 2}
                    _ => [value],
                };
                foreach (var item in values)
                {
                    if (item.ValueKind == JsonValueKind.Number && item.TryGetInt32(out var id) && id > 0) yield return (property.Name, id);
                }
            }
        }
    }

    /// <summary>The kind of record a field points at, from the database model; null when it is just a number.</summary>
    private static Type? Target(AppDbContext db, string? entityType, string field)
    {
        var entity = db.Model.GetEntityTypes().FirstOrDefault(t => t.ClrType.Name == entityType);
        var key = entity?.GetForeignKeys().FirstOrDefault(f => f.Properties.Count == 1 && f.Properties[0].Name.Equals(field, StringComparison.OrdinalIgnoreCase));
        if (key is not null) return key.PrincipalEntityType.ClrType;

        // Ids with no declared relationship, and the lists some events carry.
        if (field.EndsWith("WorkerId", StringComparison.OrdinalIgnoreCase) || field.Equals("workerIds", StringComparison.OrdinalIgnoreCase)
            || field.Equals("workersChanged", StringComparison.OrdinalIgnoreCase)) return typeof(Data.Entities.Worker);
        return null;
    }

    private static async Task<Dictionary<int, string>> LoadAsync<T>(AppDbContext db, List<int> ids, CancellationToken ct) where T : class
    {
        var key = db.Model.FindEntityType(typeof(T))!.FindPrimaryKey()!.Properties;
        if (key.Count != 1 || key[0].ClrType != typeof(int)) return [];
        var column = key[0].Name;
        var records = await db.Set<T>().AsNoTracking().Where(e => ids.Contains(EF.Property<int>(e, column))).ToListAsync(ct);
        var found = new Dictionary<int, string>();
        foreach (var record in records)
        {
            var name = Naming.Select(n => typeof(T).GetProperty(n)?.GetValue(record) as string).FirstOrDefault(v => !string.IsNullOrWhiteSpace(v));
            if (name is null) continue;
            if (record is Data.Entities.Worker worker) name = $"{worker.FullName} ({worker.WorkerCode})";
            found[(int)typeof(T).GetProperty(column)!.GetValue(record)!] = name;
        }

        return found;
    }
}
