import { describe, expect, it } from "vitest";
import { paymentReceipt, statementPeriod } from "@/lib/statement";
import type { LedgerEntry, Snapshot } from "@/lib/domain";
const row = (id: string, date: string, kind: "invoice" | "payment", amount: number, runningBalance: number): LedgerEntry => ({ id, date, kind, amount, runningBalance, pharmacyId: "p", reference: id, entryDate: date, notes: "", version: 1, attachmentId: null, attachmentName: null });
const rows = [row("D0001", "2026-10-01", "invoice", 1000, 1000), row("P1", "2026-11-01", "payment", 200, 800), row("D0002", "2026-11-30", "invoice", 50.125, 850.125), row("P2", "2026-12-01", "payment", 100, 750.125)];
describe("same-period statement figures", () => {
  it("includes both endpoints, splits debit/credit and preserves server opening/closing balances", () => {
    const result = statementPeriod(rows, "2026-11-01", "2026-11-30");
    expect(result.rows.map((r) => r.id)).toEqual(["P1", "D0002"]);
    expect(result).toMatchObject({ opening: 1000, invoiced: 50.125, paid: 200, closing: 850.125 });
  });
  it("uses the preceding server balance for an empty period", () => {
    expect(statementPeriod(rows, "2026-11-02", "2026-11-29")).toMatchObject({ rows: [], opening: 800, closing: 800, paid: 0, invoiced: 0 });
  });
  it("does not derive running balances from displayed sums", () => {
    expect(statementPeriod([row("D1", "2026-11-01", "invoice", 10, 123)]).closing).toBe(123);
  });
  it("sums three-decimal values without floating point artifacts", () => {
    expect(statementPeriod([row("a", "2026-11-01", "payment", .1, 0), row("b", "2026-11-01", "payment", .2, 0)]).paid).toBe(.3);
  });
});
describe("fresh payment receipt", () => {
  const snapshot: Snapshot = { pharmacies: [{ id: "p", name: "صيدلية", companyId: "delta", totalInvoiced: 1050.125, totalPaid: 300, remaining: 750.125 }], ledger: rows, summary: { totalInvoiced: 1050.125, totalCollected: 300, outstanding: 750.125 } };
  it("uses the exact payment's updated running balance, not the current total or a previous balance", () => {
    expect(paymentReceipt(snapshot, "delta", "P1").remaining).toBe(800);
  });
  it("rejects a payment belonging to the other company", () => {
    expect(() => paymentReceipt(snapshot, "yafa", "P1")).toThrow();
  });
  it("does not issue a receipt if the saved payment is missing from the refreshed data", () => {
    expect(() => paymentReceipt(snapshot, "delta", "missing")).toThrow();
  });
});
