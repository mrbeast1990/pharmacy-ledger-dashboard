import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
export function db(): SupabaseClient { return supabase as unknown as SupabaseClient; }
export function check(error: { message: string; code?: string | undefined } | null) {
  if (error)
    throw new Error(
      error.code === "23505"
        ? "هذا السجل أو رقم الفاتورة موجود بالفعل. راجع الحساب قبل المحاولة مجدداً."
        : `تعذّرت العملية: ${error.message}`,
    );
}
