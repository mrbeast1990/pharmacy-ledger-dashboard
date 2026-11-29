import { useState } from "react";
import { useCompany } from "@/lib/company";
import { openAttachment } from "@/lib/data";
import { btnOutline } from "./states";
export function AttachmentButton({ id, name }: { id: string; name: string }) {
  const { companyId } = useCompany();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function open() {
    setPending(true);
    setError("");
    try {
      await openAttachment(companyId, id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <span className="print:hidden">
      <button className={btnOutline} disabled={pending} onClick={open}>
        {pending ? "جارٍ التحميل…" : name}
      </button>
      {error && (
        <span role="alert" className="block text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}
