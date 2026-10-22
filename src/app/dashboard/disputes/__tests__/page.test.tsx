/**
 * /dashboard/disputes is a legacy URL for the single disputes list at
 * /disputes (whose DisputeList handles the paginated envelope).
 */
const mockRedirectCalls: string[] = [];

jest.mock("next/navigation", () => ({
  redirect: (url: string) => {
    mockRedirectCalls.push(url);
    throw new Error("NEXT_REDIRECT");
  },
}));

import DashboardDisputesRedirect from "../page";

describe("/dashboard/disputes", () => {
  it("redirects to the canonical disputes list", () => {
    expect(() => DashboardDisputesRedirect()).toThrow("NEXT_REDIRECT");
    expect(mockRedirectCalls).toEqual(["/disputes"]);
  });
});
