/**
 * /disputes/wizard used to fake a submission. It must now hand off to the
 * real, API-backed dispute flow instead of rendering anything of its own.
 */
// Plain recorder, not jest.fn(): the project config resets mock
// implementations between tests.
const mockRedirectCalls: string[] = [];

jest.mock("next/navigation", () => ({
  redirect: (url: string) => {
    mockRedirectCalls.push(url);
    throw new Error("NEXT_REDIRECT");
  },
}));

import DisputeWizardRedirect from "../page";

describe("/disputes/wizard", () => {
  it("redirects to the real dispute flow at /disputes/new", () => {
    expect(() => DisputeWizardRedirect()).toThrow("NEXT_REDIRECT");
    expect(mockRedirectCalls).toEqual(["/disputes/new"]);
  });
});
