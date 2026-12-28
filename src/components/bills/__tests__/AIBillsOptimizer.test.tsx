/**
 * AIBillsOptimizer component tests.
 *
 * The card this covers used to show an "Optimization Score" out of 100, a
 * "Total Monthly Savings" figure, negotiation tips quoting a competitor's
 * advertised price, and a usage score per subscription. None of it came from
 * anywhere — the route returned a fixed object. The old version of this file
 * asserted those values, so the suite held them in place.
 *
 * It now shows what the user's own `recurring_bills` rows support, and these
 * tests pin that — including the places where a figure is genuinely unknown.
 */

import React from "react";
import { screen, waitFor, fireEvent, within } from "@testing-library/react";
import { renderWithProviders } from "@/__tests__/utils/test-utils";
import AIBillsOptimizer from "@/components/financial/AIBillsOptimizer";
import { server } from "@/__tests__/mocks/server";
import { rest } from "msw";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: "test-user-id", email: "test@example.com" },
    isAuthenticated: true,
  }),
}));

jest.mock("@/components/ui/Toast", () => ({
  useToast: () => ({
    error: jest.fn(),
    success: jest.fn(),
    info: jest.fn(),
  }),
}));

const ROUTE = "http://localhost/api/financial/bills/optimizations";

const loaded = async () => {
  await waitFor(
    () => {
      expect(document.querySelector(".animate-pulse")).not.toBeInTheDocument();
    },
    { timeout: 3000 },
  );
};

const regionFor = (name: string) =>
  within(screen.getByRole("region", { name }));

/** Serve a specific payload from the route for one test. */
const serve = (body: Record<string, unknown>) =>
  server.use(rest.get(ROUTE, (_req, res, ctx) => res(ctx.json(body))));

describe("AIBillsOptimizer", () => {
  describe("Component Rendering", () => {
    it("should render loading state initially", () => {
      renderWithProviders(<AIBillsOptimizer />);
      expect(document.querySelector(".animate-pulse")).toBeInTheDocument();
    });

    it("totals the recurring bills per month, and counts them", async () => {
      renderWithProviders(<AIBillsOptimizer />);
      await loaded();

      expect(screen.getByText("Bill Analysis")).toBeInTheDocument();
      expect(screen.getByText("$394.99")).toBeInTheDocument();
      expect(
        screen.getByText(/Across 3 active bills, each normalised to a month/i),
      ).toBeInTheDocument();
    });

    it("shows no optimization score, because nothing computes one", async () => {
      renderWithProviders(<AIBillsOptimizer />);
      await loaded();

      // The removed fabrications. Each was shown to every user from a
      // hardcoded object.
      expect(screen.queryByText(/Optimization Score/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/\/100/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Total Monthly Savings/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Success Rate/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Best time to call/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Usage Score/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/competitor pricing/i)).not.toBeInTheDocument();
    });

    it("reports a bill charged above its own average", async () => {
      renderWithProviders(<AIBillsOptimizer />);
      await loaded();

      expect(
        regionFor("Charged more than usual").getByText(
          /Last charged \$140, against an average of \$120\. Up \$20 \(16\.7%\)\./,
        ),
      ).toBeInTheDocument();
    });

    it("names the days bills land together, without inventing a payday", async () => {
      renderWithProviders(<AIBillsOptimizer />);
      await loaded();

      const clusters = regionFor("Days your bills land together");
      expect(clusters.getByText("$229.99 due on the 1st")).toBeInTheDocument();
      expect(
        clusters.getByText("2 bills: Internet Service, Electricity"),
      ).toBeInTheDocument();
      // The old card told everyone their "paycheck schedule (1st and 15th)".
      expect(screen.queryByText(/paycheck/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Move from/i)).not.toBeInTheDocument();
    });

    it("groups spend by category", async () => {
      renderWithProviders(<AIBillsOptimizer />);
      await loaded();

      const categories = regionFor("Where the money goes");
      expect(categories.getByText("utilities")).toBeInTheDocument();
      expect(categories.getByText(/\$229\.99\/mo/)).toBeInTheDocument();
      expect(categories.getByText("insurance")).toBeInTheDocument();
    });

    it("lists bills that vary month to month", async () => {
      renderWithProviders(<AIBillsOptimizer />);
      await loaded();

      expect(
        regionFor("Bills that change month to month").getByText(
          "Electricity, $140/mo",
        ),
      ).toBeInTheDocument();
    });

    it("shows the caller's real negotiation record", async () => {
      renderWithProviders(<AIBillsOptimizer />);
      await loaded();

      expect(screen.getByText("$35")).toBeInTheDocument();
      expect(
        screen.getByText(
          /Saved per month across 2 successful attempts of 3\./i,
        ),
      ).toBeInTheDocument();
    });

    it("says no attempts rather than showing a 0% success rate", async () => {
      serve({
        success: true,
        data: {
          bills: [],
          monthlyTotal: 0,
          byCategory: [],
          dueDateClusters: [],
          amountIncreases: [],
          variableBills: [],
          negotiation: null,
        },
      });

      renderWithProviders(<AIBillsOptimizer />);
      await loaded();

      expect(screen.getByText("No attempts yet")).toBeInTheDocument();
      expect(screen.queryByText("0%")).not.toBeInTheDocument();
    });

    it("says so plainly when there are no bills recorded", async () => {
      serve({
        success: true,
        data: {
          bills: [],
          monthlyTotal: 0,
          byCategory: [],
          dueDateClusters: [],
          amountIncreases: [],
          variableBills: [],
          negotiation: null,
        },
      });

      renderWithProviders(<AIBillsOptimizer />);
      await loaded();

      expect(
        screen.getByText(/No recurring bills are recorded yet/i),
      ).toBeInTheDocument();
    });

    it("names a variable bill without a figure when its frequency is unreadable", async () => {
      serve({
        success: true,
        data: {
          bills: [],
          monthlyTotal: 0,
          byCategory: [],
          dueDateClusters: [],
          amountIncreases: [],
          variableBills: [
            {
              id: "b",
              name: "Water",
              category: "utilities",
              provider: null,
              amount: 60,
              frequency: null,
              monthlyAmount: null,
              dueDay: null,
              isVariable: true,
            },
          ],
          negotiation: null,
        },
      });

      renderWithProviders(<AIBillsOptimizer />);
      await loaded();

      // "Water — $0/mo" would be a lie; the name alone is not.
      const variable = regionFor("Bills that change month to month");
      expect(variable.getByText("Water")).toBeInTheDocument();
      expect(variable.queryByText(/\$0/)).not.toBeInTheDocument();
    });
  });

  describe("User Interactions", () => {
    it("should toggle expand/collapse", async () => {
      renderWithProviders(<AIBillsOptimizer />);
      await loaded();

      fireEvent.click(screen.getByRole("button", { name: /collapse/i }));
      await waitFor(() => {
        expect(
          screen.getByRole("button", { name: /expand/i }),
        ).toBeInTheDocument();
      });
      expect(
        screen.queryByRole("region", { name: "Where the money goes" }),
      ).not.toBeInTheDocument();
    });

    it("does not paint its buttons as an opaque white block", async () => {
      renderWithProviders(<AIBillsOptimizer />);
      await loaded();

      // White text on a white button hides the label. Enforced repo-wide by
      // eslint-rules/no-invisible-on-white.js.
      for (const name of [/collapse/i, /refresh/i]) {
        const tokens = screen
          .getByRole("button", { name })
          .className.split(/\s+/);
        expect(tokens).not.toContain("bg-white");
        expect(tokens).toContain("text-gray-900");
        expect(tokens).toContain("dark:text-white");
      }
    });
  });

  describe("Error Handling", () => {
    it("refuses to render a failed read as a user with no bills", async () => {
      serve({
        degraded: true,
        success: true,
        data: {
          bills: [],
          monthlyTotal: 0,
          byCategory: [],
          dueDateClusters: [],
          amountIncreases: [],
          variableBills: [],
          negotiation: null,
        },
        _meta: { fallback: true },
      });

      renderWithProviders(<AIBillsOptimizer />);
      await loaded();

      expect(screen.getByText(/could not be loaded/i)).toBeInTheDocument();
      // None of the zeroes may reach the screen.
      expect(screen.queryByText("$0")).not.toBeInTheDocument();
      expect(
        screen.queryByText(/No recurring bills are recorded yet/i),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /try again/i }),
      ).toBeInTheDocument();
    });

    it("renders nothing when the request itself fails", async () => {
      server.use(
        rest.get(ROUTE, (_req, res, ctx) =>
          res(ctx.status(500), ctx.json({ error: "Failed" })),
        ),
      );

      renderWithProviders(<AIBillsOptimizer />);
      await loaded();

      expect(screen.queryByText("Bill Analysis")).not.toBeInTheDocument();
    });
  });

  describe("Accessibility", () => {
    it("labels each panel so a goal appearing in several is unambiguous", async () => {
      renderWithProviders(<AIBillsOptimizer />);
      await loaded();

      for (const name of [
        "Charged more than usual",
        "Days your bills land together",
        "Bills that change month to month",
        "Where the money goes",
      ]) {
        expect(screen.getByRole("region", { name })).toBeInTheDocument();
      }
    });
  });
});
