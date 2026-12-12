/**
 * AnalyticsEngine user report summary (G-010).
 *
 * The summary used to state "N disputes with X% success rate". getUserAnalytics
 * does not read the user's disputes yet, so the rate described nothing; the
 * summary now reports counts.
 */

import { AnalyticsEngine } from "@/lib/analytics/analytics-engine";

describe("AnalyticsEngine.generateReport('user')", () => {
  it("summarises the user's disputes as counts, not a success rate", async () => {
    const report = await AnalyticsEngine.generateReport("user", "user-1");

    expect(report.summary).toBe("User has 0 disputes, 0 successful");
    expect(report.summary).not.toMatch(/%|success rate/i);
  });

  it("uses the counts getUserAnalytics returns", async () => {
    const spy = jest
      .spyOn(AnalyticsEngine, "getUserAnalytics")
      .mockResolvedValue({
        ...(await AnalyticsEngine.getUserAnalytics("user-2")),
        total_disputes: 5,
        successful_disputes: 2,
      });

    const report = await AnalyticsEngine.generateReport("user", "user-2");

    expect(report.summary).toBe("User has 5 disputes, 2 successful");
    spy.mockRestore();
  });

  it("requires a userId for a user report", async () => {
    await expect(AnalyticsEngine.generateReport("user")).rejects.toThrow(
      "userId required for user report",
    );
  });
});
