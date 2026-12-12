import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db, check } from "./supabase";
import {
  moneyInput,
  validDate,
  type CompanyId,
  type CompanySettings,
  type Snapshot,
} from "./domain";

interface BalanceRow {
  id: string;
  company_id: CompanyId;
  name: string;
  total_invoiced: number;
  total_paid: number;
  remaining: number;
}
interface EntryRow {
  id: string;
  pharmacy_id: string;
  kind: "invoice" | "payment";
  reference: string;
  amount: number;
  document_date: string;
  created_at: string;
  running_balance: number;
  notes: string;
  version: number;
  attachment_id: string | null;
  attachment_name: string | null;
}
export function snapshotOptions(companyId: CompanyId) {
  return {
    queryKey: ["snapshot", companyId],
    staleTime: 1000,
    queryFn: async (): Promise<Snapshot> => {
      const { data, error } = await db().rpc("company_snapshot", { p_company: companyId });
      check(error);
      if (!data) throw new Error("لا تملك صلاحية الوصول إلى هذه الشركة.");
      return {
        pharmacies: data.pharmacies.map((p: BalanceRow) => ({
          id: p.id,
          companyId: p.company_id,
          name: p.name,
          totalInvoiced: Number(p.total_invoiced),
          totalPaid: Number(p.total_paid),
          remaining: Number(p.remaining),
        })),
        ledger: data.ledger.map((e: EntryRow) => ({
          id: e.id,
          pharmacyId: e.pharmacy_id,
          kind: e.kind,
          reference: e.reference || "سداد",
          amount: Number(e.amount),
          date: e.document_date,
          entryDate: e.created_at,
          runningBalance: Number(e.running_balance),
          notes: e.notes,
          version: e.version,
          attachmentId: e.attachment_id,
          attachmentName: e.attachment_name,
        })),
        summary: data.summary,
      };
    },
  };
}
export function useSnapshot(companyId: CompanyId) {
  return useQuery(snapshotOptions(companyId));
}
export function useRefresh() {
  const cache = useQueryClient();
  return async (companyId: CompanyId): Promise<Snapshot> => {
    await cache.invalidateQueries({ queryKey: ["snapshot", companyId] });
    // fetchQuery propagates refresh failures rather than returning an old cached balance.
    return cache.fetchQuery({ ...snapshotOptions(companyId), staleTime: 1000 });
  };
}
export async function addPharmacy(companyId: CompanyId, id: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 200) throw new Error("أدخل اسم الصيدلية (حتى ٢٠٠ حرف).");
  const existing = await db()
    .from("pharmacies")
    .select("name")
    .eq("company_id", companyId)
    .eq("id", id)
    .maybeSingle();
  check(existing.error);
  if (existing.data) {
    if (existing.data.name !== trimmed)
      throw new Error("سبق حفظ هذا الطلب باسم مختلف. راجع الحسابات وحدّث الصفحة.");
    return;
  }
  const { error } = await db()
    .from("pharmacies")
    .insert({ id, company_id: companyId, name: trimmed });
  check(error);
}
const fileTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export function validateFile(file: File, logo = false) {
  if (
    !fileTypes.includes(file.type) ||
    (logo && file.type === "application/pdf") ||
    file.size < 1 ||
    file.size > 10 * 1024 * 1024 ||
    file.name.length > 255
  )
    throw new Error(
      "اختر JPEG أو PNG أو WebP" + (logo ? "" : " أو PDF") + " بحجم لا يتجاوز 10 ميغابايت.",
    );
}
export async function upload(companyId: CompanyId, file: File, logo = false) {
  validateFile(file, logo);
  const {
    data: { user },
    error: authError,
  } = await db().auth.getUser();
  check(authError);
  if (!user) throw new Error("سجّل الدخول أولاً.");
  const id = crypto.randomUUID();
  const path = `${user.id}/${companyId}/${id}`;
  const { error } = await db()
    .storage.from("ledger-private")
    .upload(path, file, { contentType: file.type, upsert: false });
  check(error);
  const result = await db().from("attachments").insert({
    id,
    company_id: companyId,
    object_path: path,
    name: file.name,
    mime_type: file.type,
    size_bytes: file.size,
  });
  if (result.error)
    throw new Error(
      `رُفع الملف الخاص، لكن لم يُربط بالسجل: ${result.error.message}. لم تُحفظ الحركة.`,
    );
  return id;
}
export async function downloadFile(companyId: CompanyId, id: string) {
  const { data, error } = await db()
    .from("attachments")
    .select("object_path")
    .eq("company_id", companyId)
    .eq("id", id)
    .single();
  check(error);
  const result = await db().storage.from("ledger-private").download(data!.object_path);
  check(result.error);
  if (!result.data) throw new Error("تعذّر تحميل الملف.");
  return result.data;
}
export async function openAttachment(companyId: CompanyId, id: string) {
  // Open synchronously so the user's popup blocker does not suppress the download.
  const popup = window.open("", "_blank");
  if (!popup) throw new Error("اسمح بفتح نافذة المرفق في المتصفح.");
  popup.opener = null;
  try {
    const url = URL.createObjectURL(await downloadFile(companyId, id));
    popup.location.replace(url);
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    popup.close();
    throw e;
  }
}
export async function createEntry(
  kind: "invoice" | "payment",
  id: string,
  companyId: CompanyId,
  fd: FormData,
) {
  const amount = moneyInput(String(fd.get("amount") ?? ""));
  const date = String(fd.get("documentDate") ?? "");
  const pharmacyId = String(fd.get("pharmacyId") ?? "");
  // Invoice numbers are assigned atomically by the database for each company.
  const reference = kind === "invoice" ? "" : String(fd.get("receiptNumber") ?? "").trim();
  if (!validDate(date)) throw new Error("اختر تاريخ مستند صحيحاً.");
  if (!pharmacyId || reference.length > 100)
    throw new Error("اختر الصيدلية، وتأكد أن الرقم لا يتجاوز ١٠٠ حرف.");
  // A stable UUID survives failed requests in the mounted form. A confirmed existing
  // record is a successful retry, never a second insert or an implicit edit.
  const table = kind === "invoice" ? "invoices" : "payments";
  const previous = await db()
    .from(table)
    .select("id,pharmacy_id,reference,amount,document_date")
    .eq("company_id", companyId)
    .eq("id", id)
    .maybeSingle();
  check(previous.error);
  if (previous.data) {
    const p = previous.data;
    if (
      p.pharmacy_id !== pharmacyId ||
      (kind === "payment" && p.reference !== reference) ||
      Number(p.amount) !== Number(amount) ||
      p.document_date !== date
    )
      throw new Error(
        "سبق حفظ هذا الطلب بقيم أخرى. لم تُعدّل الحركة السابقة. راجع الحساب وحدّث الصفحة.",
      );
    return;
  }
  const file = fd.get("attachment");
  const attachmentId = file instanceof File && file.size ? await upload(companyId, file) : null;
  const { error } = await db().from(table).insert({
    id,
    company_id: companyId,
    pharmacy_id: pharmacyId,
    reference,
    amount,
    document_date: date,
    attachment_id: attachmentId,
  });
  check(error);
}
export async function replaceAttachment(
  kind: "invoice" | "payment",
  companyId: CompanyId,
  id: string,
  oldId: string | null,
  file: File,
) {
  const attachmentId = await upload(companyId, file);
  let query = db()
    .from(kind === "invoice" ? "invoices" : "payments")
    .update({ attachment_id: attachmentId })
    .eq("company_id", companyId)
    .eq("id", id);
  query = oldId ? query.eq("attachment_id", oldId) : query.is("attachment_id", null);
  const { data, error } = await query.select("id");
  check(error);
  if (!data?.length)
    throw new Error(
      "تغيّر المرفق من جلسة أخرى. حدّث الصفحة ثم راجع السجل. بقي الملف الجديد خاصاً ولم يستبدل المرفق.",
    );
}
export async function saveCompanySettings(companyId: CompanyId, s: CompanySettings, logo?: File) {
  const logoId = logo ? await upload(companyId, logo, true) : s.logoId;
  const { data, error } = await db()
    .from("company_settings")
    .update({
      name: s.name.trim(),
      address: s.address,
      phone: s.phone,
      invoice_notes: s.invoiceNotes,
      logo_id: logoId,
    })
    .eq("company_id", companyId)
    .eq("version", s.version)
    .select("company_id");
  check(error);
  if (!data?.length) throw new Error("تغيّرت الإعدادات من جلسة أخرى. حدّث الصفحة قبل إعادة الحفظ.");
  return { ...s, logoId, logoUrl: null, version: s.version + 1 };
}
export async function calculateCommission(
  companyId: CompanyId,
  from: string,
  to: string,
): Promise<{ collected: number; commission: number }> {
  if (companyId !== "yafa" || !validDate(from) || !validDate(to) || from > to)
    throw new Error("اختر فترة صحيحة لعمولة يافا.");
  const { data, error } = await db().rpc("calculate_commission", {
    p_company: companyId,
    p_from: from,
    p_to: to,
  });
  check(error);
  return data;
}

// Explicit correction operations; database triggers retain old/new values and actor.
// Existing screen layouts are kept; these operations are available to edit controls.
export interface EntryCorrection {
  amount: string;
  documentDate: string;
  pharmacyId: string;
  reference: string;
  notes: string;
  attachmentId: string | null;
}
export async function editEntry(kind: "invoice" | "payment", companyId: CompanyId, id: string, version: number, values: EntryCorrection) {
  const amount = moneyInput(values.amount);
  if (!validDate(values.documentDate) || !values.pharmacyId || values.reference.length > 100 || (kind === "invoice" && !values.reference.trim())) throw new Error("أكمل بيانات الحركة الصحيحة.");
  const { data, error } = await db().from(kind === "invoice" ? "invoices" : "payments")
    .update({amount, document_date: values.documentDate, pharmacy_id: values.pharmacyId, reference: values.reference.trim(), notes: values.notes, attachment_id: values.attachmentId})
    .eq("company_id", companyId).eq("id", id).eq("version", version).eq("is_deleted", false).select("id");
  check(error);
  if (!data?.length) throw new Error("تغيّرت الحركة أو حُذفت. حدّث الصفحة قبل المحاولة.");
}
export async function softDeleteEntry(kind: "invoice" | "payment", companyId: CompanyId, id: string, version: number) {
  const { data, error } = await db().from(kind === "invoice" ? "invoices" : "payments")
    .update({is_deleted: true}).eq("company_id", companyId).eq("id", id).eq("version", version).eq("is_deleted", false).select("id");
  check(error);
  if (!data?.length) throw new Error("تغيّرت الحركة أو حُذفت. حدّث الصفحة قبل المحاولة.");
}
