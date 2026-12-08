using HrPayroll.Api.Dtos;

namespace HrPayroll.Api.Services;

/// <summary>
/// The progress invoice arithmetic. Only unit counts are typed; every quantity and amount is worked out here.
/// Quantities are m², amounts AED; each amount is rounded to fils as it is worked out, so the rows add up to the totals.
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

    /// <summary>
    /// The two stage rows and the totals. <paramref name="previous1"/> and <paramref name="previous2"/> are the m² certified on
    /// the earlier claims; what was paid is those quantities at the stage rates, excluding VAT.
    /// </summary>
    public static ProgressClaimFigures Compute(
        decimal lpoQty, decimal rate, decimal stage1Percent, string stage1Label, string stage2Label,
        decimal previous1, decimal previous2, decimal current1, decimal current2, int alignedUnits, int installedUnits)
    {
        var (rate1, rate2) = StageRates(rate, stage1Percent);
        var s1 = Stage(stage1Label, stage1Percent, rate1, lpoQty, previous1, current1);
        var s2 = Stage(stage2Label, 100m - stage1Percent, rate2, lpoQty, previous2, current2);
        var subTotal = s1.CurrentAmount + s2.CurrentAmount;
        var vat = Money(subTotal * VatRate);
        return new(s1, s2, rate, s1.LpoAmount + s2.LpoAmount, s1.PaidAmount + s2.PaidAmount, s1.PendingAmount + s2.PendingAmount,
            subTotal, vat, subTotal + vat, alignedUnits, installedUnits);
    }

    /// <summary>The certified amount excluding VAT: each stage's certified m² at its rate.</summary>
    public static decimal CertifiedAmount(decimal rate, decimal stage1Percent, decimal qty1, decimal qty2)
    {
        var (rate1, rate2) = StageRates(rate, stage1Percent);
        return Money(qty1 * rate1) + Money(qty2 * rate2);
    }

    private static ProgressStageFigures Stage(string label, decimal weight, decimal rate, decimal lpoQty, decimal previous, decimal current)
    {
        var lpoAmount = Money(lpoQty * rate);
        var paid = Money(previous * rate);
        var overall = previous + current;
        return new(label, weight, rate, lpoQty, lpoAmount, paid, lpoAmount - paid, overall, previous, current, lpoQty - overall, Money(current * rate));
    }
}
