import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { companies, type CompanyId, type CompanySettings } from "./domain";
import { db, check } from "./supabase";
import { downloadFile, saveCompanySettings, useSnapshot } from "./data";
type SettingsMap = Record<CompanyId, CompanySettings>;
type CtxT = {
  companyId: CompanyId;
  setCompanyId: (c: CompanyId) => void;
  settings: SettingsMap;
  saveSettings: (id: CompanyId, s: CompanySettings, logo?: File) => Promise<CompanySettings>;
};
const Ctx = createContext<CtxT | null>(null);
export function CompanyProvider({ children }: { children: ReactNode }) {
  const [companyId, setCompanyId] = useState<CompanyId>("delta");
  const cache = useQueryClient();
  // This provider mounts only after the existing owner check. Start the independent
  // ledger read alongside settings; LedgerProvider shares this company-keyed query.
  useSnapshot(companyId);
  const query = useQuery({
    queryKey: ["settings"],
    queryFn: async () => {
      const { data, error } = await db()
        .from("company_settings")
        .select("*")
        .in("company_id", ["delta", "yafa"]);
      check(error);
      if (data?.length !== 2)
        throw new Error("هذا الحساب غير مخوّل. يجب تعيين المالك في قاعدة البيانات.");
      return Object.fromEntries(
        data.map((s) => [
          s.company_id,
          {
            name: s.name,
            address: s.address,
            phone: s.phone,
            invoiceNotes: s.invoice_notes,
            logoId: s.logo_id,
            logoUrl: null,
            version: s.version,
          },
        ]),
      ) as SettingsMap;
    },
  });
  const [logos, setLogos] = useState<Partial<Record<CompanyId, string>>>({});
  const [logoError, setLogoError] = useState("");
  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    setLogos({});
    setLogoError("");
    if (query.data)
      for (const id of ["delta", "yafa"] as const) {
        const logoId = query.data[id].logoId;
        if (logoId)
          downloadFile(id, logoId)
            .then((blob) => {
              if (cancelled) return;
              const url = URL.createObjectURL(blob);
              urls.push(url);
              setLogos((previous) => ({ ...previous, [id]: url }));
            })
            .catch((e: Error) => {
              if (!cancelled) setLogoError(e.message);
            });
      }
    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [query.data]);
  if (query.isPending)
    return (
      <p className="p-8" role="status">
        جارٍ تحميل إعدادات الشركة…
      </p>
    );
  if (query.error || !query.data)
    return (
      <div className="p-8" role="alert">
        <p>{query.error?.message}</p>
        <button onClick={() => void query.refetch()}>إعادة المحاولة</button>
        <button className="mx-4" onClick={() => void db().auth.signOut()}>
          تسجيل الخروج
        </button>
      </div>
    );
  const settings: SettingsMap = {
    delta: { ...query.data.delta, logoUrl: logos.delta ?? null },
    yafa: { ...query.data.yafa, logoUrl: logos.yafa ?? null },
  };
  async function saveSettings(id: CompanyId, s: CompanySettings, logo?: File) {
    const saved = await saveCompanySettings(id, s, logo);
    await cache.invalidateQueries({ queryKey: ["settings"] });
    await cache.invalidateQueries({ queryKey: ["audit", id] });
    return saved;
  }
  return (
    <Ctx.Provider value={{ companyId, setCompanyId, settings, saveSettings }}>
      {logoError && (
        <p role="alert" className="p-3 text-destructive">
          تعذّر تحميل الشعار: {logoError}
        </p>
      )}
      {children}
    </Ctx.Provider>
  );
}
export function useCompany() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCompany outside provider");
  const st = c.settings[c.companyId];
  return { ...c, company: { ...companies[c.companyId], name: st.name, logoUrl: st.logoUrl } };
}
