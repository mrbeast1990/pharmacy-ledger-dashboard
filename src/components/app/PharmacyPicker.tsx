import { useEffect, useRef, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { addPharmacy, useRefresh } from "@/lib/data";
import type { CompanyId, Pharmacy } from "@/lib/domain";
import { Field, StatusBanner, btnCls, btnOutline, inputCls, type SubmitStatus } from "./states";

export function PharmacyPicker({ companyId, companyName, pharmacies, initialPharmacyId = "" }: {
  companyId: CompanyId;
  companyName: string;
  pharmacies: Pharmacy[];
  initialPharmacyId?: string;
}) {
  const refresh = useRefresh();
  const selectRef = useRef<HTMLSelectElement>(null);
  const requestId = useRef(crypto.randomUUID());
  const [selected, setSelected] = useState(initialPharmacyId);
  const [created, setCreated] = useState<{ id: string; name: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [status, setStatus] = useState<SubmitStatus>({ state: "idle" });
  const pending = status.state === "pending";

  useEffect(() => {
    const form = selectRef.current?.form;
    const reset = () => setSelected(initialPharmacyId);
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [initialPharmacyId]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (pending) return;
    setStatus({ state: "pending" });
    try {
      const id = requestId.current;
      await addPharmacy(companyId, id, name);
      await refresh(companyId);
      setCreated({ id, name: name.trim() });
      setSelected(id);
      requestId.current = crypto.randomUUID();
      setName("");
      setStatus({ state: "success", message: "تمت إضافة الصيدلية واختيارها." });
      setOpen(false);
    } catch (error) {
      setStatus({ state: "error", message: error instanceof Error ? error.message : "تعذّرت إضافة الصيدلية." });
    }
  }

  return (
    <>
      <Field label="الصيدلية">
        <select ref={selectRef} name="pharmacyId" required value={selected} className={inputCls}
          onChange={(event) => {
            if (event.target.value === "__add_pharmacy__") {
              setStatus({ state: "idle" });
              setOpen(true);
            } else setSelected(event.target.value);
          }}>
          <option value="" disabled>اختر الصيدلية</option>
          {pharmacies.map((pharmacy) => <option key={pharmacy.id} value={pharmacy.id}>{pharmacy.name}</option>)}
          {created && !pharmacies.some((pharmacy) => pharmacy.id === created.id) && <option value={created.id}>{created.name}</option>}
          <option value="__add_pharmacy__">＋ إضافة صيدلية جديدة</option>
        </select>
      </Field>
      {!open && status.state === "success" && <StatusBanner status={status} />}
      <Dialog open={open} onOpenChange={(next) => { if (!pending) setOpen(next); }}>
        <DialogContent dir="rtl" className="max-w-[calc(100%-2rem)] rounded-lg text-start sm:max-w-md">
          <DialogTitle className="pe-6 text-start font-extrabold tracking-normal">إضافة صيدلية</DialogTitle>
          <DialogDescription className="text-start">حساب جديد في {companyName}</DialogDescription>
          <form onSubmit={add} className="space-y-5">
            <Field label="اسم الصيدلية">
              <input autoFocus name="name" required maxLength={200} value={name} disabled={pending}
                onChange={(event) => setName(event.target.value)} className={inputCls} />
            </Field>
            <StatusBanner status={status} />
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={pending} className={btnCls}>
                <Plus aria-hidden="true" />{pending ? "جارٍ الإضافة…" : "إضافة واختيار"}
              </Button>
              <Button type="button" variant="outline" disabled={pending} className={btnOutline} onClick={() => setOpen(false)}>إلغاء</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}