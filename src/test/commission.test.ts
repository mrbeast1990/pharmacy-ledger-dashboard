import { describe, expect, it } from "vitest";
import { displayDate, fmt, moneyInput, validDate } from "@/lib/domain";
describe("Libyan money and document dates", () => {
  it("formats LYD to three decimals", () => {
    expect(fmt(5.125)).toContain("د.ل");
    expect(fmt(5.125)).toContain("125");
  });
  it("displays day/month/year without a timezone shift", () =>
    expect(displayDate("2026-11-02")).toBe("02/11/2026"));
  it("accepts millimes and rejects invalid money", () => {
    expect(moneyInput("0.001")).toBe("0.001");
    for (const invalid of ["0", "-1", "NaN", "1e3", "1.1234", "1000000000000"])
      expect(() => moneyInput(invalid)).toThrow();
  });
  it("rejects nonexistent and incomplete dates", () => {
    expect(validDate("2024-02-29")).toBe(true);
    for (const value of ["", "2026-02-29", "2026-99-99", "11/02/2026"])
      expect(validDate(value)).toBe(false);
  });
});
