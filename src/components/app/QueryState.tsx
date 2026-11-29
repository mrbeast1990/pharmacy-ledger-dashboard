import { btnOutline } from "./states";
export function QueryState({
  pending,
  error,
  retry,
}: {
  pending: boolean;
  error: Error | null;
  retry: () => unknown;
}) {
  if (pending) return <p role="status">جارٍ تحميل الحسابات…</p>;
  if (error)
    return (
      <div role="alert" className="space-y-3">
        <p className="text-destructive">{error.message}</p>
        <button className={btnOutline} onClick={() => retry()}>
          إعادة المحاولة
        </button>
      </div>
    );
  return null;
}
