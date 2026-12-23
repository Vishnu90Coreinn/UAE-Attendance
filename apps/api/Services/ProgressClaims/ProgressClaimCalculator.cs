using HrPayroll.Api.Dtos;

namespace HrPayroll.Api.Services;

/// <summary>
/// The progress invoice arithmetic. Only unit counts are typed; every quantity and amount is worked out here.
/// Quantities are m² or running metres, amounts AED; each amount is rounded to fils as it is worked out, so the rows add up to the totals.
/// </summary>
public static class ProgressClaimCalculator
{
    public const decimal VatRate = 0.05m;

    /// <summary>The area of one unit in m²: width × height (mm) ÷ 1,000,000, kept to 4 decimals (2400 × 3300 is 7.92).</summary>
    public static decimal UnitArea(int width, int height) => Math.Round(width * (decimal)height / 1_000_000m, 4, MidpointRounding.AwayFromZero);

    public static decimal Money(decimal value) => Math.Round(value, 2, MidpointRounding.AwayFromZero);

    public static (decimal Rate1, decimal Rate2) StageRates(decimal rate, decimal stage1Percent)
    {
        var rate1 = Money(rate * stage1Percent / 100m);
        return (rate1, rate - rate1);
    }

    /// <summary>The m² aligned and installed on the given lines.</summary>
    public static (decimal Aligned, decimal Installed) Areas(IEnumerable<(int Aligned, int Installed, int Width, int Height)> lines)
    {
        decimal aligned = 0, installed = 0;
        foreach (var l in lines)
        {
            var unit = UnitArea(l.Width, l.Height);
            aligned += l.Aligned * unit;
            installed += l.Installed * unit;
        }
        return (Money(aligned), Money(installed));
    }

    /// <summary>One stage or part to price: what it is, its share of the rate, and its quantities.</summary>
    public sealed record Part(string Label, decimal Weight, decimal Rate, decimal Previous, decimal Current);

    /// <summary>
    /// The stage or part rows (two to four) and the totals. <c>Previous</c> is the quantity certified on the earlier claims;
    /// what was paid is those quantities at the stage rates, excluding VAT.
    /// </summary>
    public static ProgressClaimFigures Compute(decimal lpoQty, string unit, IReadOnlyList<Part> parts, int alignedUnits, int installedUnits)
    {
        var stages = parts.Select(p => Stage(p, lpoQty)).ToList();
        var subTotal = stages.Sum(s => s.CurrentAmount);
        var vat = Money(subTotal * VatRate);
        return new(stages[0], stages[1], parts.Sum(p => p.Rate), stages.Sum(s => s.LpoAmount), stages.Sum(s => s.PaidAmount),
            stages.Sum(s => s.PendingAmount), subTotal, vat, subTotal + vat, alignedUnits, installedUnits,
            stages.Count > 2 ? stages[2] : null, unit, stages.Count > 3 ? stages[3] : null);
    }

    /// <summary>The certified amount excluding VAT: each stage's certified quantity at its rate.</summary>
    public static decimal CertifiedAmount(IReadOnlyList<decimal> rates, params decimal[] quantities) =>
        rates.Select((rate, i) => Money((i < quantities.Length ? quantities[i] : 0) * rate)).Sum();

    private static ProgressStageFigures Stage(Part p, decimal lpoQty)
    {
        var lpoAmount = Money(lpoQty * p.Rate);
        var paid = Money(p.Previous * p.Rate);
        var overall = p.Previous + p.Current;
        return new(p.Label, p.Weight, p.Rate, lpoQty, lpoAmount, paid, lpoAmount - paid, overall, p.Previous, p.Current, lpoQty - overall, Money(p.Current * p.Rate));
    }
}
