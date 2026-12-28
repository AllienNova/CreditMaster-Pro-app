/** Calculator maths, input reading and product wording. */
import {
  formatMoney,
  formatMonths,
  monthlyPayment,
  monthsToSave,
  parseEntry,
  payOff,
} from "../components/marketplace/loan-math";
import {
  featureLines,
  priceText,
} from "../components/marketplace/product-text";

describe("monthlyPayment", () => {
  it("matches the standard amortisation figure", () => {
    // 200,000 at 6% over 360 months: 1,199.10 in any published table.
    expect(monthlyPayment(200000, 6, 360)).toBeCloseTo(1199.1, 2);
  });
  it("divides evenly at a zero rate instead of dividing by zero", () => {
    expect(monthlyPayment(1200, 0, 12)).toBe(100);
  });
  it("is zero with nothing borrowed or no time", () => {
    expect(monthlyPayment(0, 5, 12)).toBe(0);
    expect(monthlyPayment(100, 5, 0)).toBe(0);
  });
});

describe("payOff", () => {
  it("clears a balance with no interest", () => {
    expect(payOff(1000, 0, 100)).toEqual({
      kind: "paid",
      months: 10,
      interest: 0,
    });
  });
  it("adds interest month by month", () => {
    // 1% a month on 1000 paying 510: 10 interest, 500 left, 5 interest, done.
    const result = payOff(1000, 12, 510);
    expect(result).toMatchObject({ kind: "paid", months: 2 });
    expect(result.kind === "paid" && result.interest).toBeCloseTo(15, 6);
  });
  it("agrees with monthlyPayment, with no stray extra month", () => {
    expect(payOff(10000, 7.5, monthlyPayment(10000, 7.5, 36))).toMatchObject({
      months: 36,
    });
  });
  it("says never when the payment only covers the interest", () => {
    expect(payOff(1000, 12, 10)).toEqual({ kind: "never" });
  });
  it("gives up past 100 years", () => {
    expect(payOff(1000000, 0, 1)).toEqual({ kind: "too-long" });
  });
  it("has nothing to do for a zero balance", () => {
    expect(payOff(0, 20, 50)).toMatchObject({ months: 0 });
  });
});

it("monthsToSave rounds up, and is null with nothing saved", () => {
  expect(monthsToSave(1000, 0, 300)).toBe(4);
  expect(monthsToSave(1000, 1000, 0)).toBe(0);
  expect(monthsToSave(1000, 0, 0)).toBeNull();
});

it("formats money and months", () => {
  expect(formatMoney(1234.5)).toBe("$1,234.50");
  expect(formatMonths(1)).toBe("1 month");
  expect(formatMonths(24)).toBe("2 years");
  expect(formatMonths(13)).toBe("1 year 1 month");
});

describe("parseEntry", () => {
  const rule = { label: "Amount", above: 0, max: 5000, whole: true };
  it.each([
    ["$1,200", 1200],
    [" 5 ", 5],
  ])("reads %s", (raw, value) => {
    expect(parseEntry(raw, rule)).toEqual({ value });
  });
  it("does not call an empty box a mistake", () => {
    expect(parseEntry("", rule)).toEqual({ value: null, error: null });
  });
  it.each([
    ["abc", "Amount must be a number."],
    ["-5", "Amount must be a number."],
    ["1.2.3", "Amount must be a number."],
    ["1e9", "Amount must be a number."],
    ["0", "Amount must be more than 0."],
    ["5001", "Amount must be 5,000 or less."],
    ["2.5", "Amount must be a whole number."],
  ])("refuses %s", (raw, error) => {
    expect(parseEntry(raw, rule)).toEqual({ value: null, error });
  });
  it("allows zero and decimals where the rule does", () => {
    expect(parseEntry("0", { label: "Rate" })).toEqual({ value: 0 });
    expect(parseEntry(".5", { label: "Rate" })).toEqual({ value: 0.5 });
  });
});

describe("product wording", () => {
  it("states how often a price is paid, or only the price", () => {
    expect(priceText(10, "monthly")).toBe("$10.00 a month");
    expect(priceText(10, "yearly")).toBe("$10.00 a year");
    expect(priceText(10, "one_time")).toBe("$10.00, paid once");
    expect(priceText(10, "other")).toBe("$10.00");
  });
  it("lists only what the seller declares", () => {
    expect(
      featureLines({
        certificate: true,
        refunds: false,
        course_hours: 24,
        bureaus: ["Equifax", null, "Experian"],
        none: [],
        blank: " ",
        nested: { a: 1 },
      }),
    ).toEqual([
      "Certificate",
      "Course hours: 24",
      "Bureaus: Equifax, Experian",
    ]);
  });
});
