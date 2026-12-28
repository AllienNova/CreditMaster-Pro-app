/**
 * Every credit repair page: one h1, no skipped heading level, and no promised
 * score gain (15 U.S.C. 1679b(a)(3) bars misleading result claims).
 */

import { render, screen, waitFor } from "@testing-library/react";
import type { ComponentType } from "react";
import BuildingPage from "../building/page";
import CardsPage from "../cards/page";
import GoodwillPage from "../goodwill/page";
import InquiriesPage from "../inquiries/page";
import NegotiatePage from "../negotiate/page";
import CreditRepairPage from "../page";
import PaymentsPage from "../payments/page";

const mockPush = jest.fn();
const mockRouter = { push: mockPush };
const mockGetSession = jest.fn();
const mockSupabase = { auth: { getSession: mockGetSession } };

jest.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  usePathname: () => "/credit-repair",
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock("@/lib/supabase/client", () => ({
  createClient: () => mockSupabase,
}));
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: null, loading: false }),
}));

const PAGES: [string, ComponentType][] = [
  ["hub", CreditRepairPage],
  ["building", BuildingPage],
  ["cards", CardsPage],
  ["goodwill", GoodwillPage],
  ["inquiries", InquiriesPage],
  ["negotiate", NegotiatePage],
  ["payments", PaymentsPage],
];

const PROMISES =
  /[+-]\s?\d+\s?(points?|pts)|guaranteed|boost your score|will (raise|improve|increase)/i;

describe.each(PAGES)("Credit repair %s page", (_name, Page) => {
  it("has a sound outline and promises nothing", async () => {
    mockGetSession.mockResolvedValue({ data: { session: { user: {} } } });
    const { container } = render(<Page />);
    await screen.findByRole("heading", { level: 1 });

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

  it("sends a signed-out reader to sign in", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    render(<Page />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/auth/login"));
  });
});
