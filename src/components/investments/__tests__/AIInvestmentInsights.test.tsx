/**
 * AIInvestmentInsights Component Tests
 *
 * Tests for the Investments AI Insights component
 */

import React from "react";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { renderWithProviders, setupUser } from "@/__tests__/utils/test-utils";
import AIInvestmentInsights from "../AIInvestmentInsights";
import { server } from "@/__tests__/mocks/server";
import { rest } from "msw";

describe("AIInvestmentInsights", () => {
  describe("Component Rendering", () => {
    it("should render loading state initially", () => {
      renderWithProviders(<AIInvestmentInsights />);

      // Check for loading animation class
      const loadingElements = document.querySelectorAll(".animate-pulse");
      expect(loadingElements.length).toBeGreaterThan(0);
    });

    it("should render investment insights after data loads", async () => {
      renderWithProviders(<AIInvestmentInsights />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/AI Investment Intelligence/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      expect(
        screen.getByText(/Powered by advanced market analysis/i),
      ).toBeInTheDocument();
    });

    it("should display portfolio health score", async () => {
      renderWithProviders(<AIInvestmentInsights />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Portfolio Health Score/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // 62 is derived from breadth and concentration, not a fixed 78.
      expect(screen.getByText(/62\/100/)).toBeInTheDocument();
    });

    /**
     * The server no longer sends buy/sell calls, price targets, market
     * predictions or performance forecasts: they cannot be computed from a
     * holdings table, and inventing them was the defect. These assert the
     * sections stay hidden rather than rendering a heading over nothing.
     */
    it("does not show investment recommendations the server cannot support", async () => {
      renderWithProviders(<AIInvestmentInsights />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Portfolio Risk Analysis/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      expect(
        screen.queryByText(/AI Investment Recommendations/i),
      ).not.toBeInTheDocument();
      // The figures the hardcoded route shipped to every user.
      expect(screen.queryByText(/AAPL Target/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/\$195\.50/)).not.toBeInTheDocument();
    });

    it("does not show market predictions or performance forecasts", async () => {
      renderWithProviders(<AIInvestmentInsights />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Portfolio Risk Analysis/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      expect(screen.queryByText(/Market Predictions/i)).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Performance Forecasts/i),
      ).not.toBeInTheDocument();
    });

    it("should display risk analysis derived from real holdings", async () => {
      renderWithProviders(<AIInvestmentInsights />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Portfolio Risk Analysis/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      expect(screen.getByText(/38\/100/)).toBeInTheDocument();
      // Factors name a measurable property of the portfolio, not market mood.
      expect(
        screen.getByText(/Single-position concentration/i),
      ).toBeInTheDocument();
      expect(screen.getByText(/Number of holdings/i)).toBeInTheDocument();
      // "Market Volatility" was a fabricated factor with no data behind it.
      expect(screen.queryByText(/Market Volatility/i)).not.toBeInTheDocument();
    });

    it("should display the portfolio's real allocation breakdown", async () => {
      renderWithProviders(<AIInvestmentInsights />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Diversification Suggestions/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      expect(screen.getAllByText(/Technology/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Healthcare/i).length).toBeGreaterThan(0);
    });

    it("surfaces concentration as an insight, naming the real position", async () => {
      renderWithProviders(<AIInvestmentInsights />);

      await waitFor(
        () => {
          expect(screen.getByText(/Key AI Insights/i)).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      expect(
        screen.getAllByText(/31\.4% of the portfolio/i).length,
      ).toBeGreaterThan(0);
    });
  });

  describe("User Interactions", () => {
    it("should toggle expand/collapse", async () => {
      renderWithProviders(<AIInvestmentInsights />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/AI Investment Intelligence/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Content should be visible initially
      expect(screen.getByText(/Portfolio Health Score/i)).toBeInTheDocument();

      // Find the toggle button by its SVG icon
      const toggleButtons = screen.getAllByRole("button");
      const toggleButton = toggleButtons.find((btn) =>
        btn.querySelector("svg"),
      );

      // Use fireEvent instead of user.click to avoid MouseEvent polyfill issues
      if (toggleButton) {
        fireEvent.click(toggleButton);

        // Content should be hidden after click
        await waitFor(() => {
          expect(
            screen.queryByText(/Portfolio Health Score/i),
          ).not.toBeInTheDocument();
        });
      }
    });

    it("should display risk level badges", async () => {
      renderWithProviders(<AIInvestmentInsights />);

      // Badges now hang off the risk factors, which are computed from the
      // portfolio. This used to wait on the recommendations section, which no
      // longer renders because the server cannot honestly populate it.
      await waitFor(
        () => {
          expect(
            screen.getByText(/Portfolio Risk Analysis/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      const mediumElements = screen.getAllByText(/medium/i);
      expect(mediumElements.length).toBeGreaterThan(0);
    });
  });

  describe("Error Handling", () => {
    it("should display error state when API fails", async () => {
      server.use(
        rest.get(
          "http://localhost/api/financial/investments/ai-insights",
          (req, res, ctx) => {
            return res(
              ctx.status(500),
              ctx.json({ error: "Failed to fetch investment insights" }),
            );
          },
        ),
      );

      renderWithProviders(<AIInvestmentInsights />);

      await waitFor(
        () => {
          // Component shows error message
          expect(
            screen.getByText(/Error loading AI insights/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Check for error message
      expect(
        screen.getByText(/Failed to fetch AI investment insights/i),
      ).toBeInTheDocument();

      // Check for retry button
      expect(
        screen.getByRole("button", { name: /retry/i }),
      ).toBeInTheDocument();
    });

    it("should allow retry after error", async () => {
      server.use(
        rest.get(
          "http://localhost/api/financial/investments/ai-insights",
          (req, res, ctx) => {
            return res(
              ctx.status(500),
              ctx.json({ error: "Failed to fetch investment insights" }),
            );
          },
        ),
      );

      renderWithProviders(<AIInvestmentInsights />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Error loading AI insights/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      const retryButton = screen.getByRole("button", { name: /retry/i });

      // Use fireEvent instead of user.click
      fireEvent.click(retryButton);

      // Loading state should appear
      await waitFor(() => {
        const loadingElements = document.querySelectorAll(".animate-pulse");
        expect(loadingElements.length).toBeGreaterThan(0);
      });
    });
  });
});
