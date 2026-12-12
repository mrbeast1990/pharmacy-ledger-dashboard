import type { CompanyId, LedgerEntry, Snapshot } from "./domain";

// The RPC supplies chronological rows and authoritative running balances.
// Only aggregate displayed period values here; never calculate running balances.
export function statementPeriod(rows: LedgerEntry[], from = "", to = "") {
  const selected = rows.filter((row) => (!from || row.date >= from) && (!to || row.date <= to));
  const preceding = from ? rows.filter((row) => row.date < from) : [];
  const opening = preceding.at(-1)?.runningBalance ?? 0;
  const sum = (kind: LedgerEntry["kind"]) => selected.reduce((total, row) =>
    total + (row.kind === kind ? Math.round(row.amount * 1000) : 0), 0) / 1000;
  return { rows: selected, opening, invoiced: sum("invoice"), paid: sum("payment"),
    closing: selected.at(-1)?.runningBalance ?? opening };
}

export function paymentReceipt(snapshot: Snapshot, companyId: CompanyId, paymentId: string) {
  const payment = snapshot.ledger.find((row) => row.id === paymentId && row.kind === "payment");
  const pharmacy = snapshot.pharmacies.find((p) => p.id === payment?.pharmacyId && p.companyId === companyId);
  if (!payment || !pharmacy || !Number.isFinite(payment.runningBalance))
    throw new Error("تعذّر تأكيد رصيد الإيصال. أعد المحاولة لتحديث الحساب دون تكرار السداد.");
  return { payment, pharmacy, remaining: payment.runningBalance };
}
export type PaymentReceipt = ReturnType<typeof paymentReceipt>;
