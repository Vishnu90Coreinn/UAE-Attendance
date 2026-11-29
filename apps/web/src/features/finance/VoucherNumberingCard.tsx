import { useEffect, useState, type FormEvent } from "react";
import { getFinVoucherNumbering, saveFinVoucherNumbering } from "../../api/finance";
import { ApiError } from "../../api/client";
import { TextField } from "../../components/TextField";
import { Button, Card, CardHeader } from "../../ui";

/** Where each run of voucher numbers continues, so they can carry on from the paper books. */
export function VoucherNumberingCard() {
  const [receipt, setReceipt] = useState("");
  const [payment, setPayment] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.resolve(getFinVoucherNumbering())
      .then((n) => {
        if (!n) return;
        setReceipt(String(n.nextReceiptNo));
        setPayment(String(n.nextPaymentNo));
        setLoaded(true);
      })
      .catch(() => setFailure("The voucher numbers could not be loaded. Reload to try again."));
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    setFailure(null);
    setMessage(null);
    try {
      await saveFinVoucherNumbering({ nextReceiptNo: Number(receipt), nextPaymentNo: Number(payment) });
      setMessage("Voucher numbers saved.");
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) setErrors(Object.fromEntries(Object.entries(error.fieldErrors).map(([key, messages]) => [key, messages.join(" ")])));
      else setFailure("The voucher numbers could not be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Voucher numbers" description="The number the next voucher gets. To carry on from the paper books, enter one more than the last slip used, and stop using the books." />
      <div className="space-y-4 p-5">
        {failure && <p role="alert" className="text-sm text-red-700">{failure}</p>}
        {message && <p role="status" className="text-sm text-green-800">{message}</p>}
        {loaded && (
          <form onSubmit={save} noValidate className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Next receipt voucher" inputMode="numeric" value={receipt} onChange={(e) => setReceipt(e.target.value.replace(/\D/g, ""))} error={errors.nextReceiptNo} />
              <TextField label="Next payment voucher" inputMode="numeric" value={payment} onChange={(e) => setPayment(e.target.value.replace(/\D/g, ""))} error={errors.nextPaymentNo} />
            </div>
            <Button type="submit" disabled={busy}>Save numbers</Button>
          </form>
        )}
      </div>
    </Card>
  );
}
