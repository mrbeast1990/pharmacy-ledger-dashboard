import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PharmacyPicker } from "@/components/app/PharmacyPicker";

const operations = vi.hoisted(() => ({ add: vi.fn(), refresh: vi.fn() }));
vi.mock("@/lib/data", () => ({ addPharmacy: operations.add, useRefresh: () => operations.refresh }));
beforeEach(() => { vi.clearAllMocks(); });
afterEach(cleanup);

function open(name = "صيدلية الشفاء") {
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "__add_pharmacy__" } });
  fireEvent.change(screen.getByLabelText("اسم الصيدلية"), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "إضافة واختيار" }));
}

describe("inline pharmacy creation", () => {
  it.each(["delta", "yafa"] as const)("creates and selects a pharmacy in %s without submitting the entry", async (companyId) => {
    operations.add.mockResolvedValue(undefined);
    operations.refresh.mockResolvedValue(undefined);
    const saveEntry = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(<form onSubmit={saveEntry}><PharmacyPicker companyId={companyId} companyName={companyId} pharmacies={[]} /></form>);
    open();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const id = operations.add.mock.calls[0]?.[1];
    expect(typeof id).toBe("string");
    expect(operations.add).toHaveBeenCalledWith(companyId, id, "صيدلية الشفاء");
    expect(operations.refresh).toHaveBeenCalledWith(companyId);
    expect(screen.getByRole("combobox")).toHaveValue(id);
    expect(saveEntry).not.toHaveBeenCalled();
  });

  it("preserves the name and request ID on failure without changing the selected pharmacy", async () => {
    operations.add.mockRejectedValueOnce(new Error("تعذّر الاتصال")).mockResolvedValueOnce(undefined);
    operations.refresh.mockResolvedValue(undefined);
    render(<PharmacyPicker companyId="delta" companyName="دلتا الشمال" pharmacies={[]} />);
    open();
    await screen.findByText(/تعذّر الاتصال/);
    expect(screen.getByLabelText("اسم الصيدلية")).toHaveValue("صيدلية الشفاء");
    expect(screen.getByRole("combobox", { hidden: true })).toHaveValue("");
    expect(operations.refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "إضافة واختيار" }));
    await waitFor(() => expect(operations.add).toHaveBeenCalledTimes(2));
    expect(operations.add.mock.calls[1]?.[1]).toBe(operations.add.mock.calls[0]?.[1]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("discards a created selection when switching companies", async () => {
    operations.add.mockResolvedValue(undefined);
    operations.refresh.mockResolvedValue(undefined);
    const { rerender } = render(<PharmacyPicker key="delta" companyId="delta" companyName="دلتا الشمال" pharmacies={[]} />);
    open();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    rerender(<PharmacyPicker key="yafa" companyId="yafa" companyName="يافا" pharmacies={[]} />);
    expect(screen.getByRole("combobox")).toHaveValue("");
    expect(screen.queryByRole("option", { name: "صيدلية الشفاء" })).toBeNull();
  });
});