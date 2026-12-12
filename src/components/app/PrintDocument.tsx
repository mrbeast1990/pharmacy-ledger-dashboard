import { createPortal } from "react-dom";
import { useEffect, useState, type ReactNode } from "react";
import { Printer } from "lucide-react";
import { fmt, type CompanySettings } from "@/lib/domain";
import { formatDate } from "@/lib/format";
import type { PaymentReceipt } from "@/lib/statement";
import { btnOutline } from "./states";

export function PrintButton({ label = "طباعة / حفظ PDF", disabled = false }: { label?: string; disabled?: boolean }) {
  return <button type="button" disabled={disabled} onClick={() => window.print()} className={`${btnOutline} print:hidden disabled:opacity-50`}>
    <Printer className="h-4 w-4" aria-hidden="true" />{label}
  </button>;
}

export function PrintDocument({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  return mounted ? createPortal(<div className="ledger-print-host" dir="rtl">{children}</div>, document.body) : null;
}

export function PrintHeading({ settings, title, pharmacy, period }: {
  settings: CompanySettings; title: string; pharmacy: string; period?: string;
}) {
  return <header className="print-heading">
    {settings.logoUrl && <img src={settings.logoUrl} alt={`شعار ${settings.name}`} />}
    <div><h1>{settings.name}</h1>{settings.address && <p>{settings.address}</p>}
      {settings.phone && <p><bdi>{settings.phone}</bdi></p>}</div>
    <h2>{title}</h2><p>الصيدلية: <strong>{pharmacy}</strong></p>{period && <p>الفترة: {period}</p>}
  </header>;
}

export function ReceiptPrint({ receipt, settings }: { receipt: PaymentReceipt; settings: CompanySettings }) {
  return <PrintDocument><PrintHeading settings={settings} title="إيصال سداد" pharmacy={receipt.pharmacy.name} />
    <dl className="receipt-details">
      <dt>مرجع السداد</dt><dd><bdi>{receipt.payment.reference}</bdi></dd>
      <dt>تاريخ السداد</dt><dd>{formatDate(receipt.payment.date)}</dd>
      <dt>المبلغ المدفوع</dt><dd>{fmt(receipt.payment.amount)}</dd>
      <dt>الرصيد المتبقي بعد السداد</dt><dd>{fmt(receipt.remaining)}</dd>
    </dl>
  </PrintDocument>;
}
