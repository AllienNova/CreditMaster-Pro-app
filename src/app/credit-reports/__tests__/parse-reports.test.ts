/**
 * `parseReports` — the adapter between the per-bureau response envelope and
 * the flat list `/credit-reports` renders.
 *
 * The page previously read `data.reports`, a key no branch of
 * `/api/credit-bureau/report` returns, so `reports` was always `[]` and a user
 * with three pulled reports saw the same empty state as a user with none.
 * Nothing failed, which is why it survived: an empty list is a legitimate
 * screen.
 */

import type { CreditReport } from "@/types/credit-bureau";

import { parseReports } from "@/lib/credit-bureau/parse-reports";

function report(over: Partial<CreditReport> = {}): CreditReport {
  return {
    id: "r-1",
    userId: "u-1",
    bureau: "experian",
    reportDate: new Date("2026-01-01"),
    creditScore: 712,
    scoreFactors: [],
    personalInfo: {},
    accounts: [],
    ...over,
  } as CreditReport;
}

function ok(data: CreditReport, bureau = "experian") {
  return { success: true, data, bureau, timestamp: "2026-01-01T00:00:00.000Z" };
}

describe("parseReports", () => {
  it("flattens the all-bureaus map into a list", () => {
    const body = {
      success: true,
      data: {
        experian: ok(report({ id: "r-ex" }), "experian"),
        equifax: ok(report({ id: "r-eq", bureau: "equifax" }), "equifax"),
        transunion: ok(report({ id: "r-tu", bureau: "transunion" }), "transunion"),
      },
    };

    expect(parseReports(body).map((r) => r.id)).toEqual(["r-ex", "r-eq", "r-tu"]);
  });

  it("returns the single report when one bureau was requested", () => {
    // The route sends a bare BureauResponse, not a map, when `?bureau=` is set.
    const body = { success: true, data: ok(report({ id: "r-only" })) };

    expect(parseReports(body).map((r) => r.id)).toEqual(["r-only"]);
  });

  it("drops a bureau that failed rather than rendering a blank card", () => {
    const body = {
      success: true,
      data: {
        experian: ok(report({ id: "r-ex" })),
        equifax: {
          success: false,
          error: "Bureau unavailable",
          bureau: "equifax",
          timestamp: "2026-01-01T00:00:00.000Z",
        },
      },
    };

    expect(parseReports(body).map((r) => r.id)).toEqual(["r-ex"]);
  });

  it("drops a bureau that reported success with no payload", () => {
    const body = {
      success: true,
      data: {
        experian: { success: true, bureau: "experian", timestamp: "t" },
      },
    };

    expect(parseReports(body)).toEqual([]);
  });

  it("returns an empty list for every shape it does not recognise", () => {
    // Specifically including `{ reports: [...] }` — the shape the page used to
    // believe in. If that key ever starts arriving, this test is where the
    // decision to support it gets made, rather than silently.
    for (const body of [
      null,
      undefined,
      "a string",
      42,
      {},
      { success: true },
      { data: null },
      { data: "nope" },
      { reports: [report()] },
    ]) {
      expect(parseReports(body)).toEqual([]);
    }
  });

  it("does not treat the envelope itself as a report", () => {
    // The goal-detail crash was exactly this: falling through to assigning the
    // envelope, so every field read undefined.
    const body = { success: true, data: { experian: ok(report()) } };
    const [first] = parseReports(body);

    expect((first as unknown as Record<string, unknown>).success).toBeUndefined();
    expect(first.id).toBe("r-1");
  });
});
