import { createContext, useContext, type ReactNode } from "react";
import { useCompany } from "./company";
import { useSnapshot } from "./data";
import type { Snapshot } from "./domain";
import { StatusBanner } from "@/components/app/states";
const LedgerContext = createContext<Snapshot | null>(null);
export function LedgerProvider({children}: {children: ReactNode}) {
 const {companyId} = useCompany();
 const query = useSnapshot(companyId);
 if (query.isPending) return <StatusBanner status={{state:"pending"}} />;
 if (query.error || !query.data) return <div><StatusBanner status={{state:"error",message:query.error?.message ?? "تعذّر تحميل الحسابات"}} /><button onClick={() => void query.refetch()}>إعادة المحاولة</button></div>;
 return <LedgerContext.Provider value={query.data}><div key={companyId}>{children}</div></LedgerContext.Provider>;
}
export function useLedger() {
 const data=useContext(LedgerContext);
 if (!data) throw new Error("useLedger outside provider");
 return data;
}
