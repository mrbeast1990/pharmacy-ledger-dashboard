import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ from: vi.fn(), update: vi.fn(), eq: vi.fn(), select: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ db: () => ({ from: state.from }), check: (error: {message: string} | null) => { if(error) throw new Error(error.message); } }));
import { editEntry, softDeleteEntry } from "@/lib/data";
beforeEach(() => {
 vi.clearAllMocks();
 const query = {update: state.update, eq: state.eq, select: state.select};
 state.from.mockReturnValue(query); state.update.mockReturnValue(query); state.eq.mockReturnValue(query);
 state.select.mockResolvedValue({data: [{id:"entry"}], error:null});
});
describe("audited correction adapter", () => {
 it("scopes corrections to company, record, loaded version and active rows", async () => {
  await editEntry("payment", "yafa", "entry", 3, {amount:"12.125", documentDate:"2026-11-29", pharmacyId:"account", reference:"P1", notes:"corrected", attachmentId:null});
  expect(state.from).toHaveBeenCalledWith("payments");
  expect(state.update).toHaveBeenCalledWith({amount:"12.125",document_date:"2026-11-29",pharmacy_id:"account",reference:"P1",notes:"corrected",attachment_id:null});
  expect(state.eq.mock.calls).toEqual([["company_id","yafa"],["id","entry"],["version",3],["is_deleted",false]]);
 });
 it("soft deletes by update and reports a stale version as failure", async () => {
  state.select.mockResolvedValue({data:[], error:null});
  await expect(softDeleteEntry("invoice","delta","entry",2)).rejects.toThrow();
  expect(state.from).toHaveBeenCalledWith("invoices");
  expect(state.update).toHaveBeenCalledWith({is_deleted:true});
  expect(state.eq.mock.calls).toEqual([["company_id","delta"],["id","entry"],["version",2],["is_deleted",false]]);
 });
 it("rejects invalid money before issuing a correction", async () => {
  await expect(editEntry("invoice","delta","entry",1,{amount:"-1",documentDate:"2026-11-29",pharmacyId:"account",reference:"I1",notes:"",attachmentId:null})).rejects.toThrow();
  expect(state.from).not.toHaveBeenCalled();
 });
});
