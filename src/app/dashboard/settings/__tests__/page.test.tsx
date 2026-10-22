/**
 * /dashboard/settings was a fake, disconnected settings page; it now hands
 * off to the real, API-backed settings at /settings/profile.
 */
const mockRedirectCalls: string[] = [];

jest.mock("next/navigation", () => ({
  redirect: (url: string) => {
    mockRedirectCalls.push(url);
    throw new Error("NEXT_REDIRECT");
  },
}));

import DashboardSettingsRedirect from "../page";

describe("/dashboard/settings", () => {
  it("redirects to the real settings", () => {
    expect(() => DashboardSettingsRedirect()).toThrow("NEXT_REDIRECT");
    expect(mockRedirectCalls).toEqual(["/settings/profile"]);
  });
});
