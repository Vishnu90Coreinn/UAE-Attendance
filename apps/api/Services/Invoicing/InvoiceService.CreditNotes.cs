using System.Data;
using System.Globalization;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services;

// Tax credit notes: taking back part or all of what an issued invoice still asks for.
public sealed partial class InvoiceService
{
    public static string FormatCreditNumber(int next) => "CN-" + next.ToString("000000", CultureInfo.InvariantCulture);

    private static decimal Credited(Invoice invoice) => invoice.CreditNotes.Where(c => c.Status == InvoiceStatuses.Issued).Sum(c => c.Total);

    private static CreditNoteResponse ToCreditResponse(CreditNote c) => new(
        c.Id, c.Number, c.Status, c.NoteDate, c.Reason,
        c.Lines.OrderBy(l => l.LineNo).Select(l => new InvoiceLineResponse(l.LineNo, l.Description, l.Quantity, l.Rate, l.Taxable, l.Vat, l.Amount)).ToList(),
        c.SubTotal, c.VatTotal, c.Total, c.CreatedBy, c.CancelledUtc, c.CancelReason);

    public async Task<DocumentResult> AddCreditNoteAsync(int id, CreditNoteRequest request, CancellationToken ct)
    {
        var errors = new Dictionary<string, string[]>();
        var reason = (request.Reason ?? "").Trim();
        if (reason.Length == 0) errors["reason"] = ["Enter why the credit is given."];
        else if (reason.Length > 300) errors["reason"] = ["Reason must be 300 characters or fewer."];
        if (request.NoteDate is null) errors["noteDate"] = ["Enter the credit note date."];
        else if (request.NoteDate > Today) errors["noteDate"] = ["The credit note date cannot be in the future."];

        var requested = request.Lines ?? [];
        if (requested.Count == 0) errors["lines"] = ["Add at least one line."];
        else if (requested.Count > MaxLines) errors["lines"] = [$"A credit note can have at most {MaxLines} lines."];
        for (var i = 0; i < requested.Count && i < MaxLines; i++)
        {
            var line = requested[i];
            var description = (line?.Description ?? "").Trim();
            if (description.Length == 0) errors[$"lines[{i}].description"] = ["Enter a description."];
            else if (description.Length > 500) errors[$"lines[{i}].description"] = ["Description must be 500 characters or fewer."];
            if (line?.Quantity is null || line.Quantity < 0 || line.Quantity > MaxAmount || decimal.Round(line.Quantity.Value, 3) != line.Quantity.Value)
                errors[$"lines[{i}].quantity"] = ["Enter a quantity of 0 or more with at most 3 decimal places."];
            if (line?.Rate is null || line.Rate < 0 || line.Rate > MaxAmount || decimal.Round(line.Rate.Value, 2) != line.Rate.Value)
                errors[$"lines[{i}].rate"] = ["Enter a rate of 0 or more with at most 2 decimal places."];
        }
        if (errors.Count > 0) return new(400, Errors: errors);

        // The same guard as issuing an invoice: two credit notes can never share a number or both take the same balance.
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        try
        {
            var invoice = await LoadAsync(id, tracked: true, ct);
            if (invoice is null) return new(404);
            if (invoice.Status != InvoiceStatuses.Issued) return new(409, Message: "A credit note can only be raised against an issued invoice.");
            var date = request.NoteDate!.Value;
            if (date < invoice.InvoiceDate) return new(400, Errors: new() { ["noteDate"] = ["The credit note cannot be dated before the invoice."] });
            if (await periods.LockedMessageAsync(date, ct) is { } lockedMonth) return new(409, Message: lockedMonth + " Change the credit note date, or ask a Manager to unlock the month.");

            var note = new CreditNote { NoteDate = date, Reason = reason, CreatedBy = Actor, CreatedUtc = Now };
            var n = 0;
            foreach (var line in requested)
            {
                var (taxable, vat, amount) = InvoiceCalculator.Line(line.Quantity!.Value, line.Rate!.Value, invoice.VatTreatment);
                if (amount > MaxTotal) return new(400, Errors: new() { [$"lines[{n}].rate"] = ["This line is too large."] });
                note.Lines.Add(new CreditNoteLine { LineNo = ++n, Description = line.Description!.Trim(), Quantity = line.Quantity.Value, Rate = line.Rate.Value, Taxable = taxable, Vat = vat, Amount = amount });
            }
            (note.SubTotal, note.VatTotal, note.Total) = InvoiceCalculator.Totals(note.Lines.Select(l => (l.Taxable, l.Vat, l.Amount)));

            var balance = invoice.Total - invoice.Payments.Sum(p => p.Amount) - Credited(invoice);
            if (note.Total <= 0) return new(400, Errors: new() { ["lines"] = ["The credit must be above 0."] });
            if (note.Total > balance)
                return new(400, Errors: new() { ["lines"] = [$"The credit is more than the balance due ({balance.ToString("N2", CultureInfo.InvariantCulture)}). Money already received has to be removed or repaid first."] });

            var settings = await db.DocumentSettings.FromSqlRaw("SELECT * FROM DocumentSettings WITH (UPDLOCK, HOLDLOCK) WHERE Id = 1").SingleAsync(ct);
            note.Number = FormatCreditNumber(settings.NextCreditNoteNumber++);
            invoice.CreditNotes.Add(note);
            invoice.UpdatedUtc = Now;
            audit.Write("CreditNoteRaised", entityType: nameof(Invoice), entityId: Id(id), details: new { number = note.Number, invoice = invoice.Number, total = note.Total, reason });
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return new(200, await ToResponseAsync(invoice, ct));
        }
        catch (Exception ex) when (ex is DbUpdateException or Microsoft.Data.SqlClient.SqlException)
        {
            return new(409, Message: "The invoice changed while you were saving. Reload and try again.");
        }
    }

    public async Task<DocumentResult> CancelCreditNoteAsync(int id, int creditNoteId, CancelInvoiceRequest request, CancellationToken ct)
    {
        var reason = (request.Reason ?? "").Trim();
        if (reason.Length == 0) return new(400, Errors: new() { ["reason"] = ["Enter the reason for cancelling."] });
        if (reason.Length > 300) return new(400, Errors: new() { ["reason"] = ["Reason must be 300 characters or fewer."] });
        var invoice = await LoadAsync(id, tracked: true, ct);
        var note = invoice?.CreditNotes.SingleOrDefault(c => c.Id == creditNoteId);
        if (invoice is null || note is null) return new(404);
        if (note.Status != InvoiceStatuses.Issued) return new(409, Message: "This credit note is already cancelled.");
        if (await periods.LockedMessageAsync(Today, ct) is { } lockedMonth) return new(409, Message: lockedMonth);   // the cancellation is booked today
        note.Status = InvoiceStatuses.Cancelled;
        note.CancelledUtc = Now;
        note.CancelReason = reason;
        invoice.UpdatedUtc = Now;
        audit.Write("CreditNoteCancelled", entityType: nameof(Invoice), entityId: Id(id), details: new { number = note.Number, invoice = invoice.Number, reason });
        await db.SaveChangesAsync(ct);
        return new(200, await ToResponseAsync(invoice, ct));
    }

    /// <summary>The credit note laid out as a document (the invoice's parties, the note's number, lines and totals), with the images to print.</summary>
    public async Task<(InvoiceResponse? Document, CreditNotePrint? Note, byte[]? Logo, byte[]? Seal)> CreditNoteForPdfAsync(int id, int creditNoteId, CancellationToken ct)
    {
        var (invoice, logo, seal) = await ForPdfAsync(id, ct);
        var note = invoice?.CreditNotes?.SingleOrDefault(c => c.Id == creditNoteId);
        if (invoice is null || note is null) return (null, null, null, null);
        var document = invoice with
        {
            Number = note.Number, Status = note.Status, DisplayStatus = note.Status, Lines = note.Lines,
            SubTotal = note.SubTotal, VatTotal = note.VatTotal, Total = note.Total, TotalInWords = AmountInWords.Aed(note.Total), Notes = "",
        };
        return (document, new CreditNotePrint(note.NoteDate, invoice.Number ?? "", note.Reason), logo, seal);
    }
}

/// <summary>What a credit note prints that an invoice does not.</summary>
public sealed record CreditNotePrint(DateOnly NoteDate, string InvoiceNumber, string Reason);
