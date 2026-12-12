import { useLedger } from "@/lib/ledger-context";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, FilePlus2, Plus } from "lucide-react";
import { useCompany } from "@/lib/company";
import { fmt, validDate } from "@/lib/domain";
import { formatDate } from "@/lib/format";
import { statementPeriod } from "@/lib/statement";
import { DateField } from "@/components/app/DateField";
import { PrintButton, PrintDocument, PrintHeading } from "@/components/app/PrintDocument";
import { Card, EmptyState, Field, btnCls, btnOutline } from "@/components/app/states";

export const Route = createFileRoute("/_authenticated/pharmacies/$id")({
  validateSearch: (s: Record<string, unknown>): { from?: string; to?: string } => ({
    ...(typeof s["from"] === "string" && validDate(s["from"]) ? { from: s["from"] } : {}),
    ...(typeof s["to"] === "string" && validDate(s["to"]) ? { to: s["to"] } : {}),
  }),
  head: () => ({ meta: [
    { title: "دفتر حساب الصيدلية — دفتر دلتا ويافا" },
    { name: "description", content: "إجمالي الفواتير والسداد والمتبقي وحركات حساب الصيدلية." },
    { property: "og:title", content: "دفتر حساب الصيدلية" },
    { property: "og:description", content: "حركات الفواتير والسدادات لحساب الصيدلية." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: Ledger,
});

function Ledger() {
  const { id } = Route.useParams();
  const { from = "", to = "" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { companyId, company, settings } = useCompany();
  const { pharmacies, ledger } = useLedger();
  const p = pharmacies.find((x) => x.id === id && x.companyId === companyId);
  if (!p) return <EmptyState title={`هذا الحساب غير موجود في ${company.name}`} action={<Link to="/" className={btnOutline}>العودة للحسابات</Link>} />;
  const allRows = ledger.filter((e) => e.pharmacyId === p.id);
  const invalidPeriod = Boolean(from && to && from > to);
  const period = statementPeriod(allRows, from, to);
  const rows = invalidPeriod ? [] : period.rows;
  const periodLabel = !from && !to ? "كل الحركات" : `${from ? formatDate(from) : "بداية الحساب"} — ${to ? formatDate(to) : "آخر حركة"}`;
  const totals = from || to ? [period.invoiced, period.paid, period.closing] : [p.totalInvoiced, p.totalPaid, p.remaining];
  function changePeriod(key: "from" | "to", value: string) {
    void navigate({ to: ".", search: (previous) => ({ ...previous, [key]: value || undefined }), replace: true });
  }
  const table = <table className="statement-table w-full text-sm">
    <thead className="bg-muted/70 text-xs text-muted-foreground"><tr>
      {["التاريخ", "المرجع", "نوع الحركة", "المدين", "الدائن", "الرصيد المتتابع"].map((label) => <th key={label} className="p-3 text-start font-bold">{label}</th>)}
    </tr></thead>
    <tbody>
      <tr className="border-t border-border/70"><td colSpan={5} className="p-3">الرصيد الافتتاحي</td><td className="p-3 tabular-nums">{fmt(period.opening)}</td></tr>
      {rows.map((e) => <tr key={e.id} className="border-t border-border/70 transition hover:bg-muted/45">
        <td className="p-3 tabular-nums">{formatDate(e.date)}</td>
        <td className="p-3 font-semibold"><bdi>{e.reference}</bdi></td>
        <td className="p-3">{e.kind === "invoice" ? "فاتورة" : "سداد"}</td>
        <td className="p-3 tabular-nums">{e.kind === "invoice" ? fmt(e.amount) : "—"}</td>
        <td className="p-3 tabular-nums">{e.kind === "payment" ? fmt(e.amount) : "—"}</td>
        <td className="p-3 tabular-nums">{fmt(e.runningBalance)}</td>
      </tr>)}
    </tbody>
    <tfoot><tr className="border-t border-border font-bold"><td colSpan={3} className="p-3">الإجماليات</td>
      <td className="p-3 tabular-nums">{fmt(totals[0] ?? 0)}</td><td className="p-3 tabular-nums">{fmt(totals[1] ?? 0)}</td><td className="p-3 tabular-nums">{fmt(totals[2] ?? 0)}</td>
    </tr></tfoot>
  </table>;

  return (
    <div className="space-y-3 sm:space-y-6">
      <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground transition hover:text-primary"><ArrowRight className="h-4 w-4" aria-hidden="true" />العودة إلى الحسابات</Link>
      <Card className="pharmacy-heading flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-extrabold sm:text-3xl">{p.name}</h1><p className="mt-1 text-sm text-muted-foreground">{company.name}</p></div>
        <div className="flex flex-wrap gap-2">
          <Link to="/invoices/new" search={{ pharmacy: p.id }} className={btnCls}><Plus className="h-4 w-4" aria-hidden="true" />فاتورة</Link>
          <Link to="/payments/new" search={{ pharmacy: p.id }} className={btnOutline}><Plus className="h-4 w-4" aria-hidden="true" />سداد</Link>
        </div>
      </Card>
      <Card className="pharmacy-summary">
        <dl className="grid grid-cols-3 gap-2 sm:gap-5" aria-label="ملخص حساب الصيدلية">
          {["إجمالي الفواتير", "إجمالي السداد", "المتبقي"].map((label, i) => <div key={label} className="min-w-0">
            <dt className="text-[11px] font-semibold text-muted-foreground sm:text-sm">{label}</dt>
            <dd className={`mt-1 break-words text-sm font-extrabold tabular-nums sm:text-2xl ${i === 2 ? "text-debt" : "text-foreground"}`}>{fmt(totals[i] ?? 0)}</dd>
          </div>)}
        </dl>
      </Card>
      <Card className="statement-controls">
        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <Field label="من تاريخ"><DateField value={from} onChange={(value) => changePeriod("from", value)} /></Field>
          <Field label="إلى تاريخ"><DateField value={to} onChange={(value) => changePeriod("to", value)} /></Field>
          <div className="col-span-2 sm:col-span-1"><PrintButton disabled={invalidPeriod} /></div>
        </div>
        {invalidPeriod && <p role="alert" className="mt-2 text-sm text-destructive">يجب أن يكون تاريخ البداية قبل تاريخ النهاية أو مساوياً له.</p>}
      </Card>
      <Card className="overflow-hidden p-0">
        <div className="border-b border-border/70 p-3 sm:p-5"><h2 className="flex items-center gap-2 text-lg font-extrabold"><FilePlus2 className="h-5 w-5 text-primary" aria-hidden="true" />حركات الحساب</h2></div>
        {rows.length === 0 && <p className="p-4 text-sm text-muted-foreground">لا توجد حركات في هذه الفترة.</p>}
        <ul className="space-y-3 bg-background p-3 md:hidden" aria-label="حركات الحساب">{rows.map((e) => <li key={e.id} className="space-y-2 rounded-xl border border-border/70 bg-card p-3 shadow-card">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <div className="flex min-w-0 items-center gap-2"><span className="shrink-0 rounded-full bg-muted px-2 py-1 text-xs font-bold">{e.kind === "invoice" ? "فاتورة" : "سداد"}</span>
              <span className="truncate font-semibold">{e.kind === "invoice" ? <Link to="/invoices/$id" params={{ id: e.id }} className="text-primary">{e.reference}</Link> : e.reference}</span></div>
            <span className="font-extrabold tabular-nums">{fmt(e.amount)}</span>
          </div>
          <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground tabular-nums"><time>{formatDate(e.date)}</time><span>الرصيد المتتابع: {fmt(e.runningBalance)}</span></div>
        </li>)}</ul>
        <div className="hidden overflow-x-auto md:block">{table}</div>
      </Card>
      {!invalidPeriod && <PrintDocument><PrintHeading settings={settings[companyId]} title="كشف حساب الصيدلية" pharmacy={p.name} period={periodLabel} />{table}</PrintDocument>}
    </div>
  );
}
