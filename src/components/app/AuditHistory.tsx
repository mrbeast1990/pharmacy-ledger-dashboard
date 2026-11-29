import { useQuery } from "@tanstack/react-query";
import { db, check } from "@/lib/supabase";
import { useCompany } from "@/lib/company";
import { displayTimestamp } from "@/lib/domain";
import { useState } from "react";
import { btnOutline } from "./states";
import { AttachmentButton } from "./AttachmentButton";
export function AuditHistory({ table, recordId }: { table: string; recordId: string }) {
  const { companyId } = useCompany();
  const [page, setPage] = useState(0);
  const query = useQuery({
    queryKey: ["audit", companyId, table, recordId, page],
    queryFn: async () => {
      const { data, error, count } = await db()
        .from("audit_log")
        .select("*", { count: "exact" })
        .eq("company_id", companyId)
        .eq("table_name", table)
        .eq("record_id", recordId)
        .order("id", { ascending: false })
        .range(page * 50, page * 50 + 49);
      check(error);
      return { rows: data ?? [], count: count ?? 0 };
    },
  });
  return (
    <details className="print:hidden rounded-lg border p-4">
      <summary className="cursor-pointer">سجل التغييرات</summary>
      {query.isPending ? (
        <p>جارٍ التحميل…</p>
      ) : query.error ? (
        <p role="alert">{query.error.message}</p>
      ) : (
        <div className="space-y-3 pt-3">
          {!query.data?.rows.length && <p>لا توجد تغييرات مسجّلة.</p>}
          {query.data?.rows.map((row) => (
            <div key={row.id} className="border-t pt-2 text-xs">
              <p>
                {displayTimestamp(row.occurred_at)} — {row.action === "INSERT" ? "إضافة" : "تعديل"}{" "}
                — {row.actor_id}
              </p>
              {(row.before_data?.attachment_id || row.before_data?.logo_id) && (
                <AttachmentButton
                  id={row.before_data.attachment_id || row.before_data.logo_id}
                  name="فتح المرفق السابق"
                />
              )}
              <details>
                <summary>القيم السابقة والجديدة</summary>
                <pre dir="ltr" className="max-h-64 overflow-auto whitespace-pre-wrap">
                  {JSON.stringify({ before: row.before_data, after: row.after_data }, null, 2)}
                </pre>
              </details>
            </div>
          ))}
          <div className="flex gap-2">
            <button className={btnOutline} disabled={page === 0} onClick={() => setPage(page - 1)}>
              الأحدث
            </button>
            <button
              className={btnOutline}
              disabled={(page + 1) * 50 >= (query.data?.count ?? 0)}
              onClick={() => setPage(page + 1)}
            >
              الأقدم
            </button>
          </div>
        </div>
      )}
    </details>
  );
}
