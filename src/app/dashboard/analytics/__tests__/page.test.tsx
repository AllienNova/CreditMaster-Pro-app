/**
 * Dashboard analytics: no sample data when the load fails (G-010).
 *
 * On a non-OK response or a network error the page used to fill itself with a
 * hardcoded set (scores 620 -> 678, 12 disputes at a 75% success rate, five
 * score factors). Every user whose request failed saw that history as theirs.
 * It now shows an error state instead.
 *
 * ON MOCKING: MSW handler override, not `global.fetch` (MSW intercepts fetch).
 */

import React from "react";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import UserAnalyticsPage from "../page";

const ANALYTICS = "http://localhost/api/user/analytics";

function expectNoSampleData() {
  expect(screen.queryByText(/678/)).not.toBeInTheDocument();
  expect(screen.queryByText(/75%/)).not.toBeInTheDocument();
  expect(screen.queryByText("Payment History")).not.toBeInTheDocument();
}

describe("UserAnalyticsPage", () => {
  it("shows an error, not sample data, when the API answers non-OK", async () => {
    server.use(
      rest.get(ANALYTICS, (_req, res, ctx) =>
        res(ctx.status(500), ctx.json({ error: "boom" })),
      ),
    );

    render(<UserAnalyticsPage />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("We couldn't load your analytics");
    expect(screen.getByRole("link", { name: "Back to dashboard" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
    expectNoSampleData();
  });

  it("shows an error, not sample data, when the request fails", async () => {
    server.use(
      rest.get(ANALYTICS, (_req, res) => res.networkError("connection reset")),
    );

    render(<UserAnalyticsPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't load your analytics",
    );
    expectNoSampleData();
  });

  it("renders the user's own analytics when the load succeeds", async () => {
    server.use(
      rest.get(ANALYTICS, (_req, res, ctx) =>
        res(
          ctx.json({
            creditHistory: [
              { date: "Jan", score: 601 },
              { date: "Feb", score: 607 },
            ],
            disputeStats: { total: 4, resolved: 2, pending: 2, successRate: 50 },
            scoreFactors: [],
            recommendations: [],
          }),
        ),
      ),
    );

    render(<UserAnalyticsPage />);

    expect(await screen.findByText("Credit Analytics")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("50%", { exact: false })).toBeInTheDocument();
  });
});
