export type CompanyId = "delta" | "yafa";
export interface Company {
  id: CompanyId;
  name: string;
  hasCommission: boolean;
  logoUrl: string | null;
}
export interface CompanySettings {
  name: string;
  address: string;
  phone: string;
  invoiceNotes: string;
  logoUrl: string | null;
  logoId: string | null;
  version: number;
}
export interface Pharmacy {
  id: string;
  companyId: CompanyId;
  name: string;
  totalInvoiced: number;
  totalPaid: number;
  remaining: number;
}
export interface LedgerEntry {
  id: string;
  pharmacyId: string;
  kind: "invoice" | "payment";
  reference: string;
  amount: number;
  date: string;
  entryDate: string;
  runningBalance: number;
  notes: string;
  version: number;
  attachmentId: string | null;
  attachmentName: string | null;
}
export interface CompanySummary {
  totalInvoiced: number;
  totalCollected: number;
  outstanding: number;
}
export interface Snapshot {
  pharmacies: Pharmacy[];
  ledger: LedgerEntry[];
  summary: CompanySummary;
}
export const companies: Record<CompanyId, Company> = {
  delta: { id: "delta", name: "دلتا الشمال", hasCommission: false, logoUrl: null },
  yafa: { id: "yafa", name: "يافا", hasCommission: true, logoUrl: null },
};
export const fmt = (n: number) =>
  new Intl.NumberFormat("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 3 }).format(n) +
  " د.ل";
// Date-only documents are never parsed as instants or shifted by a time zone.
export function displayDate(value?: string) {
  if (!value) return "—";
  const [year, month, day] = value.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}
export function displayTimestamp(value: string) {
  return new Intl.DateTimeFormat("ar-LY", {
    timeZone: "Africa/Tripoli",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}
export function validDate(value: string) {
  const parsed = new Date(value + "T00:00:00Z");
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number(value.slice(0, 4)) >= 1900 &&
    Number(value.slice(0, 4)) <= 9999 &&
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}
export function moneyInput(value: string) {
  if (!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,3})?$/.test(value) || Number(value) <= 0)
    throw new Error("أدخل مبلغاً موجباً حتى ثلاثة أرقام عشرية.");
  return value;
}
