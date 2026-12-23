import { useEffect, useState } from "react";
import { ApiError, apiGetFile } from "../../api/client";
import { StatusBadge, type StatusTone } from "../../ui";
import type { InvoiceDisplayStatus } from "../../api/invoices";

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "Something went wrong. Please try again.";
}

/** Field name -> message from a failed request, or an empty map. */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || !error.fieldErrors) return {};
  return Object.fromEntries(Object.entries(error.fieldErrors).map(([key, messages]) => [key, messages[0]]));
}

export function todayInDubai(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

const STATUS_LABEL: Record<InvoiceDisplayStatus, string> = {
  Draft: "Draft",
  Issued: "Issued",
  PartPaid: "Part-paid",
  Paid: "Paid",
  Credited: "Credited",
  Cancelled: "Cancelled",
};
const STATUS_TONE: Record<InvoiceDisplayStatus, StatusTone> = {
  Draft: "neutral",
  Issued: "info",
  PartPaid: "warning",
  Paid: "success",
  Credited: "neutral",
  Cancelled: "danger",
};

/** Whole days from a YYYY-MM-DD due date to `today`; never negative. */
export function daysOverdue(dueDate: string, today = todayInDubai()): number {
  const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`);
  return Math.max(0, Math.round(ms / 86_400_000));
}

/**
 * One pill per invoice: its status, or, when it is past due, a single red pill that says so and for how long
 * ("Overdue · 12 days", "Part-paid · Overdue 12 days").
 */
export function InvoiceStatusBadges({ status, overdue, dueDate }: { status: InvoiceDisplayStatus; overdue: boolean; dueDate?: string }) {
  if (!overdue) return <StatusBadge tone={STATUS_TONE[status]} variant="soft">{STATUS_LABEL[status]}</StatusBadge>;
  const days = dueDate ? daysOverdue(dueDate) : 0;
  const age = days > 0 ? ` ${days} ${days === 1 ? "day" : "days"}` : "";
  const text = status === "Issued" ? `Overdue${age ? ` ·${age}` : ""}` : `${STATUS_LABEL[status]} · Overdue${age}`;
  return <StatusBadge tone="danger" variant="soft">{text}</StatusBadge>;
}

/** A company picture (logo or stamp), fetched with the sign-in token (an <img> tag cannot send it). Null until loaded or when none is set. */
export function useDocumentImage(kind: "logo" | "seal", present: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!present) {
      setUrl(null);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    (async () => {
      for (const type of ["image/png", "image/jpeg"]) {
        try {
          const blob = await apiGetFile(`/api/documents/images/${kind}`, type);
          if (cancelled) return;
          objectUrl = URL.createObjectURL(blob);
          setUrl(objectUrl);
          return;
        } catch {
          /* try the other type */
        }
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [kind, present]);
  return url;
}

export function useLogoUrl(hasLogo: boolean): string | null {
  return useDocumentImage("logo", hasLogo);
}
