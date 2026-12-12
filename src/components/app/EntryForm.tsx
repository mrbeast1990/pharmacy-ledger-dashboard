import { useEffect, useRef, useState, type FormEvent } from "react";
import { Building2, Save } from "lucide-react";
import { paymentReceipt, type PaymentReceipt } from "@/lib/statement";
import { fmt } from "@/lib/domain";
import { PrintButton, ReceiptPrint } from "./PrintDocument";
import { useCompany } from "@/lib/company";
import { createEntry, useRefresh } from "@/lib/data";
import { useLedger } from "@/lib/ledger-context";
import { DateField } from "./DateField";
import { PharmacyPicker } from "./PharmacyPicker";
import { Card, Field, FilePicker, StatusBanner, btnCls, inputCls, type SubmitStatus } from "./states";

/** نموذج موحّد متصل بخدمة الفواتير والسدادات. */
export function EntryForm({ kind, initialPharmacyId, onSubmit }: {
  kind: "invoice" | "payment"; initialPharmacyId?: string; onSubmit?: (data: FormData) => Promise<unknown>;
}) {
  const { companyId, company, settings } = useCompany();
  const { pharmacies } = useLedger();
  const refresh = useRefresh();
  const requestId = useRef(crypto.randomUUID());
  const list = pharmacies.filter((p) => p.companyId === companyId);
  const [status, setStatus] = useState<SubmitStatus>({ state: "idle" });
  const isInv = kind === "invoice";
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [entryDate, setEntryDate] = useState("");
  useEffect(() => { setEntryDate(new Date().toISOString().slice(0, 10)); }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    fd.set("companyId", companyId);
    setReceipt(null);
    setStatus({ state: "pending" });
    try {
      if (onSubmit) await onSubmit(fd);
      else await createEntry(kind, requestId.current, companyId, fd);
      const updated = await refresh(companyId);
      if (!isInv) setReceipt(paymentReceipt(updated, companyId, requestId.current));
      requestId.current = crypto.randomUUID();
      setStatus({ state: "success", message: isInv ? "تم حفظ الفاتورة وظهرت في حساب الصيدلية." : "تم حفظ السداد وخُصم من حساب الصيدلية." });
      form.reset();
    } catch (err) {
      setStatus({ state: "error", message: err instanceof Error ? err.message : "تعذّر الحفظ." });
    }
  }

  const pending = status.state === "pending";
  return (
    <Card className="max-w-2xl">
      <form onSubmit={submit} className="space-y-5" key={companyId}>
        <div className="flex items-center gap-3 rounded-xl bg-muted/70 p-3.5">
          <Building2 className="h-5 w-5 text-primary" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">الشركة: <b className="font-extrabold text-foreground">{company.name}</b></p>
        </div>
        <PharmacyPicker key={companyId} companyId={companyId} companyName={company.name} pharmacies={list}
          {...(initialPharmacyId ? { initialPharmacyId } : {})} />
        <Field label={isInv ? "قيمة الفاتورة" : "قيمة السداد"}>
          <input name="amount" type="number" min="0.001" step="0.001" required dir="ltr" className={`${inputCls} text-left tabular-nums`} />
        </Field>
        <Field label={isInv ? "صورة الفاتورة الأصلية أو الملف المصمم" : "صورة قسيمة السداد"}>
          <FilePicker name="attachment" accept="image/*,application/pdf" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={isInv ? "تاريخ المستند (تاريخ الفاتورة)" : "تاريخ المستند (تاريخ القسيمة)"}>
            <DateField name="documentDate" required />
          </Field>
          <Field label="تاريخ الإدخال">
            <DateField name="entryDate" value={entryDate} readOnly />
          </Field>
        </div>
        {!isInv && <Field label="رقم القسيمة (اختياري)"><input name="receiptNumber" className={inputCls} /></Field>}
        <StatusBanner status={status} />
        <button disabled={pending} className={`${btnCls} w-full sm:w-auto`}>
          <Save className="h-4 w-4" aria-hidden="true" />
          {pending ? "جارٍ الحفظ…" : isInv ? "حفظ الفاتورة" : "حفظ السداد"}
        </button>
      </form>
      {receipt && <div className="mt-4 space-y-3 rounded-xl border border-border p-4">
        <p className="font-bold">{receipt.pharmacy.name}</p>
        <p className="text-sm">المبلغ المدفوع: {fmt(receipt.payment.amount)}</p>
        <p className="text-sm">الرصيد المتبقي بعد السداد: {fmt(receipt.remaining)}</p>
        <PrintButton label="إصدار إيصال" />
        <ReceiptPrint receipt={receipt} settings={settings[companyId]} />
      </div>}
    </Card>
  );
}
