import { formatDay, formatLabel, formatMoney, parseAmount } from "../money";

describe("money formatting", () => {
  it("puts the sign before the dollar", () => {
    expect(formatMoney(1234.5)).toBe("$1,234.50");
    expect(formatMoney(-10)).toBe("-$10.00");
    expect(formatMoney(99.6, 0)).toBe("$100");
  });

  it("never prints an invalid date, and keeps a plain date's own day", () => {
    expect(formatDay("2027-01-05")).toBe("Jan 5, 2027");
    expect(formatDay("2027-01-05T12:00:00")).toBe("Jan 5, 2027");
    expect(formatDay("")).toBeNull();
    expect(formatDay(null)).toBeNull();
    expect(formatDay("soon")).toBeNull();
  });

  it("reads stored keys as words", () => {
    expect(formatLabel("dining_out")).toBe("Dining out");
  });

  it("accepts only amounts above zero", () => {
    expect(parseAmount("$1,200.50")).toBe(1200.5);
    expect(parseAmount("0")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("")).toBeNull();
  });
});
