import { monthlyNeeded, monthsToSave } from "../goalMath";

describe("monthsToSave", () => {
  it("is plain division, rounded up to whole months", () => {
    expect(monthsToSave(1000, 300)).toBe(4);
  });

  it.each([
    [1000, undefined],
    [1000, 0],
    [1000, -5],
    [0, 100],
  ])("is unknown for %s left at %s a month", (remaining, monthly) => {
    expect(monthsToSave(remaining, monthly)).toBeNull();
  });
});

describe("monthlyNeeded", () => {
  const now = new Date("2026-11-20T00:00:00Z");

  it("spreads the rest over the months left, across a year end", () => {
    expect(monthlyNeeded(400, "2027-03-01", now)).toBe(100);
  });

  it.each([
    [400, undefined],
    [400, "2026-11-30"],
    [400, "2026-01-01"],
    [400, "not a date"],
    [0, "2027-03-01"],
  ])("is unknown for %s by %s", (remaining, date) => {
    expect(monthlyNeeded(remaining, date, now)).toBeNull();
  });
});
