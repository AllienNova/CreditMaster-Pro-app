import { safeRedirectPath } from "../safe-redirect";

describe("safeRedirectPath", () => {
  it.each([
    ["/dashboard", "/dashboard"],
    ["/disputes/new?from=alert", "/disputes/new?from=alert"],
    ["/search?q=a%26b", "/search?q=a%26b"],
    ["/budget?filter=100%", "/budget?filter=100%"],
  ])("allows same-origin path %s", (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected);
  });

  it.each([
    "https://evil.example/phish",
    "//evil.example",
    "/\\evil.example",
    "%2F%2Fevil.example",
    "javascript:alert(1)",
    "dashboard",
    "/\tevil",
    "/%2F%2Fevil.example",
    "%2Fsettings",
  ])("rejects %s", (input) => {
    expect(safeRedirectPath(input)).toBe("/dashboard");
  });

  it("uses the fallback when nothing is supplied", () => {
    expect(safeRedirectPath(null, "/onboarding")).toBe("/onboarding");
  });
});
