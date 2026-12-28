/**
 * The guidance pages must not promise a result. The Credit Repair
 * Organizations Act bars misleading claims about what a service will do for a
 * score (15 U.S.C. 1679b(a)(3)).
 */

import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { createClient } from "@/lib/supabase/server";
import AuthorizedUserPage from "../authorized-user/page";
import GoodwillPage from "../goodwill/page";
import CreditBuilderLoanPage from "../loan/page";
import CreditBuilderDashboard from "../page";
import PayForDeletePage from "../pay-for-delete/page";
import SecuredCardPage from "../secured-card/page";
import UtilizationPage from "../utilization/page";

jest.mock("@/lib/supabase/server", () => ({ createClient: jest.fn() }));
jest.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));
jest.mock("@/components/credit-builder/AICreditRoadmap", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "u-1" }, loading: false }),
}));

const PROMISES =
  /[+-]\s?\d+\s?(points?|pts)|guaranteed|boost your score|will (raise|improve|increase)/i;

const PAGES: [string, () => ReactElement][] = [
  ["authorized user", () => <AuthorizedUserPage />],
  ["goodwill", () => <GoodwillPage />],
  ["loan", () => <CreditBuilderLoanPage />],
  ["pay for delete", () => <PayForDeletePage />],
  ["secured card", () => <SecuredCardPage />],
  ["utilization", () => <UtilizationPage />],
];

const signIn = (user: { id: string } | null) =>
  jest.mocked(createClient).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user }, error: null }) },
  } as unknown as Awaited<ReturnType<typeof createClient>>);

it.each(PAGES)("%s: one h1, no skipped level, no promised gain", (_name, page) => {
  const { container } = render(page());

  const levels = screen
    .getAllByRole("heading")
    .map((heading) => Number(heading.tagName[1]));
  expect(levels.filter((level) => level === 1)).toHaveLength(1);
  levels.reduce((previous, level) => {
    expect(level - previous).toBeLessThanOrEqual(1);
    return level;
  });
  expect(container).not.toHaveTextContent(PROMISES);
});

describe("Credit builder hub", () => {
  it("lists tools without promising a gain", async () => {
    signIn({ id: "u-1" });
    const { container } = render(await CreditBuilderDashboard());

    expect(screen.getByRole("link", { name: /Credit utilization/ })).toHaveAttribute(
      "href",
      "/credit-builder/utilization",
    );
    expect(container).not.toHaveTextContent(PROMISES);
  });

  it("sends a signed-out reader to sign in", async () => {
    signIn(null);
    await expect(CreditBuilderDashboard()).rejects.toThrow("redirect /auth/login");
  });
});
