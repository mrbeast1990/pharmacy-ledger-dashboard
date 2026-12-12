import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentType } from "react";
import { companies, type CompanyId } from "@/lib/domain";
const state = vi.hoisted(() => ({
  companyId: "yafa" as CompanyId,
  calculate: vi.fn(),
  create: vi.fn(),
  add: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/company", () => ({
  useCompany: () => ({ companyId: state.companyId, company: companies[state.companyId], settings: { delta: {name: "دلتا الشمال"}, yafa: {name: "يافا"} } }),
}));
vi.mock("@/lib/data", () => ({
  calculateCommission: state.calculate,
  createEntry: state.create,
  addPharmacy: state.add,
  useRefresh: () => state.refresh,
  useSnapshot: () => ({
    isPending: false,
    error: null,
    refetch: vi.fn(),
    data: {
      pharmacies: [{ id: "test-pharmacy", companyId: state.companyId, name: "Test account" }],
      ledger: [],
      summary: { totalInvoiced: 0, totalCollected: 0, outstanding: 0 },
    },
  }),
}));
vi.mock("@/lib/ledger-context", () => ({ useLedger: () => ({ pharmacies: [{id: "test-pharmacy", companyId: state.companyId, name: "Test account", totalInvoiced: 0, totalPaid: 0, remaining: 0}], ledger: [], summary: {totalInvoiced: 0, totalCollected: 0, outstanding: 0} }) }));
import { Route } from "@/routes/_authenticated/statement";
import { EntryForm } from "@/components/app/EntryForm";
// The unchanged Link components need no router for these isolated empty lists.
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const original = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...original,
    Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  };
});
const Statement = Route.options.component as ComponentType;
beforeEach(() => {
  state.companyId = "yafa";
  vi.clearAllMocks();
});
afterEach(cleanup);
describe("existing UI connected to real operations", () => {
  it("only requests commission on click, passes the selected company/period, and clears it on period change", async () => {
    state.calculate.mockResolvedValue({ collected: 1000, commission: 50 });
    render(<Statement />);
    expect(state.calculate).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("من تاريخ"), { target: { value: "01/11/2026" } });
    fireEvent.change(screen.getByLabelText("إلى تاريخ"), { target: { value: "30/11/2026" } });
    fireEvent.click(screen.getByRole("button", { name: "احسب العمولة" }));
    await waitFor(() =>
      expect(state.calculate).toHaveBeenCalledWith("yafa", "2026-11-01", "2026-11-30"),
    );
    await screen.findByText(/المحصل في الفترة/);
    fireEvent.change(screen.getByLabelText("من تاريخ"), { target: { value: "01/10/2026" } });
    expect(screen.queryByText(/المحصل في الفترة/)).toBeNull();
  });
  it("does not offer commission for Delta", () => {
    state.companyId = "delta";
    render(<Statement />);
    expect(screen.queryByRole("button", { name: "احسب العمولة" })).toBeNull();
    expect(state.calculate).not.toHaveBeenCalled();
  });
  it("reports failed invoice save and preserves entered fields without claiming success", async () => {
    state.create.mockRejectedValue(new Error("Database unavailable"));
    const { container } = render(<EntryForm kind="invoice" />);
    expect(screen.queryByLabelText("رقم الفاتورة")).toBeNull();
    const amount = container.querySelector<HTMLInputElement>('input[name="amount"]')!;
    fireEvent.change(amount, { target: { value: "10.125" } });
    fireEvent.submit(container.querySelector("form")!);
    await screen.findByText(/Database unavailable/);
    expect(amount).toHaveValue(10.125);
    expect(screen.queryByText(/تم حفظ الفاتورة/)).toBeNull();
    expect(state.refresh).not.toHaveBeenCalled();
  });
  it("resets invoice fields and refreshes only after confirmed success", async () => {
    state.create.mockResolvedValue(undefined);
    const { container } = render(<EntryForm kind="invoice" />);
    expect(screen.queryByLabelText("رقم الفاتورة")).toBeNull();
    fireEvent.submit(container.querySelector("form")!);
    await screen.findByText(/تم حفظ الفاتورة/);
    expect(state.create).toHaveBeenCalledWith(
      "invoice",
      expect.any(String),
      "yafa",
      expect.any(FormData),
    );
    expect(state.refresh).toHaveBeenCalledWith("yafa");
    const submitted = state.create.mock.calls[0]?.[3];
    expect(submitted).toBeInstanceOf(FormData);
    expect((submitted as FormData).get("invoiceNumber")).toBeNull();
    expect(screen.queryByLabelText("رقم الفاتورة")).toBeNull();
  });
});


describe("receipt after confirmed payment refresh", () => {
  it("offers a receipt only after refresh, with the exact saved payment balance", async () => {
    let complete: (value: unknown) => void = () => {};
    state.refresh.mockImplementation(() => new Promise((resolve) => { complete = resolve; }));
    state.create.mockResolvedValue(undefined);
    const { container } = render(<EntryForm kind="payment" />);
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(state.refresh).toHaveBeenCalledWith("yafa"));
    expect(screen.queryByRole("button", {name: "إصدار إيصال"})).toBeNull();
    const id = state.create.mock.calls[0]?.[1];
    complete({ pharmacies: [{id:"test-pharmacy",companyId:"yafa",name:"صيدلية",remaining:999}], ledger:[{id,pharmacyId:"test-pharmacy",kind:"payment",reference:"P1",date:"2026-12-01",amount:200,runningBalance:800}] });
    await screen.findByRole("button", {name: "إصدار إيصال"});
    expect(screen.getAllByText("الرصيد المتبقي بعد السداد: 800 د.ل")).toHaveLength(1);
  });
  it("keeps the stable request id and hides the receipt when refreshing fails", async () => {
    state.create.mockResolvedValue(undefined);
    state.refresh.mockRejectedValue(new Error("تعذّر تحديث الحساب"));
    const {container} = render(<EntryForm kind="payment" />);
    fireEvent.submit(container.querySelector("form")!);
    await screen.findByText(/تعذّر تحديث الحساب/);
    expect(screen.queryByRole("button", {name:"إصدار إيصال"})).toBeNull();
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(state.create).toHaveBeenCalledTimes(2));
    expect(state.create.mock.calls[0]?.[1]).toBe(state.create.mock.calls[1]?.[1]);
  });
});
