import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  from: vi.fn(),
  insert: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  db: () => ({ from: state.from }),
  check: (error: { message: string } | null) => {
    if (error) throw new Error(error.message);
  },
}));

import { createEntry } from "@/lib/data";

const id = "20000000-0000-4000-8000-000000000009";
const pharmacyId = "10000000-0000-4000-8000-000000000009";

function invoiceForm() {
  const fd = new FormData();
  fd.set("pharmacyId", pharmacyId);
  fd.set("amount", "10.125");
  fd.set("documentDate", "2026-11-29");
  fd.set("invoiceNumber", "CLIENT-SUPPLIED");
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  state.maybeSingle.mockResolvedValue({ data: null, error: null });
  state.insert.mockResolvedValue({ error: null });
  state.from.mockImplementation(() => {
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      maybeSingle: state.maybeSingle,
      insert: state.insert,
    };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    return query;
  });
});

describe("automatic invoice creation", () => {
  it("leaves the reference blank for atomic database numbering", async () => {
    await createEntry("invoice", id, "delta", invoiceForm());
    expect(state.from).toHaveBeenCalledWith("invoices");
    expect(state.insert).toHaveBeenCalledWith({
      id,
      company_id: "delta",
      pharmacy_id: pharmacyId,
      reference: "",
      amount: "10.125",
      document_date: "2026-11-29",
      attachment_id: null,
    });
  });

  it("accepts a retry after the database assigned the number without inserting twice", async () => {
    state.maybeSingle.mockResolvedValue({
      data: {
        id,
        pharmacy_id: pharmacyId,
        reference: "D0042",
        amount: "10.125",
        document_date: "2026-11-29",
      },
      error: null,
    });
    await expect(createEntry("invoice", id, "delta", invoiceForm())).resolves.toBeUndefined();
    expect(state.insert).not.toHaveBeenCalled();
  });
});
