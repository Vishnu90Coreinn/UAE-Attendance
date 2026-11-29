namespace HrPayroll.Api.Data.Entities;

public static class FinVoucherTypes
{
    /// <summary>Money (or a cheque) the company was given.</summary>
    public const string Receipt = "Receipt";

    /// <summary>Money (or a cheque) the company gave.</summary>
    public const string Payment = "Payment";
    public static readonly string[] All = [Receipt, Payment];
}

public static class FinVoucherMethods
{
    public const string Cash = "Cash";
    public const string Cheque = "Cheque";
    public const string BankTransfer = "Bank transfer";
    public const string Card = "Card";
    public const string Other = "Other";
    public static readonly string[] All = [Cash, Cheque, BankTransfer, Card, Other];
}

/// <summary>How a voucher stopped counting. A voucher is never deleted: its number stays in the run.</summary>
public static class FinVoucherVoidKinds
{
    public const string Voided = "Voided";
    public const string Bounced = "Bounced";
}

/// <summary>
/// A numbered receipt or payment voucher: the slip for money or a cheque that changed hands. What it says is copied from the
/// entry or cheque when it is issued, so a signed paper and the record keep matching. Receipts and payments each have their own unbroken run of numbers.
/// </summary>
public sealed class FinVoucher
{
    public int Id { get; set; }
    public string Type { get; set; } = FinVoucherTypes.Payment;
    public int Number { get; set; }

    /// <summary>The day the money (or the cheque) changed hands.</summary>
    public DateOnly Date { get; set; }

    /// <summary>Paid to (payment) or received from (receipt).</summary>
    public string Party { get; set; } = "";
    public decimal Amount { get; set; }

    /// <summary>The "Being for" line.</summary>
    public string Purpose { get; set; } = "";
    public string Method { get; set; } = FinVoucherMethods.Cash;
    public string? BankName { get; set; }
    public string? ChequeNo { get; set; }
    public DateOnly? ChequeDate { get; set; }

    /// <summary>The expense, income or capital entry behind it; null for a cheque not yet tied to one.</summary>
    public int? EntryId { get; set; }

    /// <summary>The cheque behind it, when it was paid or received by cheque.</summary>
    public int? ChequeId { get; set; }
    public string? VoidKind { get; set; }
    public string? VoidReason { get; set; }
    public DateTime? VoidedUtc { get; set; }
    public string CreatedBy { get; set; } = "";
    public DateTime CreatedUtc { get; set; }
}

/// <summary>One row: where each run of voucher numbers stands, and from when payments get vouchers.</summary>
public sealed class FinVoucherSettings
{
    public int Id { get; set; }
    public int NextReceiptNo { get; set; } = 1;
    public int NextPaymentNo { get; set; } = 1;

    /// <summary>Entries and cheques recorded before this moment get no voucher.</summary>
    public DateTime StartsUtc { get; set; }
}
