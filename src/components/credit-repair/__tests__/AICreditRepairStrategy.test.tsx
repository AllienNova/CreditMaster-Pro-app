/**
 * AICreditRepairStrategy Component Tests
 *
 * Tests for the Credit Repair AI Strategy component
 */

import React from "react";
import { screen, waitFor, within, fireEvent } from "@testing-library/react";
import { renderWithProviders, setupUser } from "@/__tests__/utils/test-utils";
import AICreditRepairStrategy from "../AICreditRepairStrategy";
import { server } from "@/__tests__/mocks/server";
import { rest } from "msw";

describe("AICreditRepairStrategy", () => {
  describe("Component Rendering", () => {
    it("should render loading state initially", () => {
      renderWithProviders(<AICreditRepairStrategy />);

      // Check for loading animation class - the component shows a pulsing div while loading
      const loadingElements = document.querySelectorAll(".animate-pulse");
      expect(loadingElements.length).toBeGreaterThan(0);
    });

    it("should render credit repair strategy after data loads", async () => {
      renderWithProviders(<AICreditRepairStrategy />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Plan Summary/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      expect(
        screen.getByText(/AI Credit Repair Strategy/i),
      ).toBeInTheDocument();
    });

    it("shows no repair score or effectiveness rating (G-010)", async () => {
      renderWithProviders(<AICreditRepairStrategy />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Plan Summary/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // The repair score was a weighted sum of invented rates.
      expect(screen.queryByText(/\/100/)).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Repair Strategy Effectiveness/i),
      ).not.toBeInTheDocument();
    });

    it("should display success metrics", async () => {
      renderWithProviders(<AICreditRepairStrategy />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Plan Summary/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // No success probability: nothing records how disputes turn out.
      expect(screen.queryByText(/Success Probability/i)).not.toBeInTheDocument();
      expect(screen.queryAllByText(/\d+\s*%\s*success/i)).toHaveLength(0);

      // The only point figure is the utilization model's.
      expect(
        screen.getByText(/Modelled Utilization Change/i),
      ).toBeInTheDocument();
      expect(screen.getAllByText(/\+18 pts/i).length).toBeGreaterThan(0);

      // Check for timeframe - use getAllByText since it appears multiple times
      const timeframeElements = screen.getAllByText(/60 days/i);
      expect(timeframeElements.length).toBeGreaterThan(0);

      // No confidence level.
      expect(screen.queryByText(/CONFIDENCE/i)).not.toBeInTheDocument();
    });

    it("should display quick wins", async () => {
      renderWithProviders(<AICreditRepairStrategy />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Quick Wins \(Start Today\)/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Check for quick win description
      expect(
        screen.getAllByText(/Pay \$3,500 before the next statement close/i)
          .length,
      ).toBeGreaterThan(0);
    });

    it("should display prioritized actions", async () => {
      renderWithProviders(<AICreditRepairStrategy />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Priority Repair Actions/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Check for action title
      expect(
        screen.getAllByText(/Dispute collection account/i).length,
      ).toBeGreaterThan(0);

      // The utilization action shows its modelled points; the dispute
      // (impact: null) shows none.
      expect(screen.getAllByText(/\+18 pts/i).length).toBeGreaterThan(0);
      expect(screen.queryByText(/\+22/)).not.toBeInTheDocument();

      // Check for priority
      expect(screen.getByText(/critical/i)).toBeInTheDocument();
    });

    it("should display impact predictions", async () => {
      renderWithProviders(<AICreditRepairStrategy />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Modelled Score Impact/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Check for action name
      expect(
        screen.getAllByText(/Reduce revolving utilization to 10%/i).length,
      ).toBeGreaterThan(0);

      // Check for score transition
      expect(screen.getByText(/640 → 658/)).toBeInTheDocument();

      // Check for score increase
      expect(screen.getAllByText(/\+18 pts/i).length).toBeGreaterThan(0);
    });

    it("should display timeline estimates", async () => {
      renderWithProviders(<AICreditRepairStrategy />);

      await waitFor(
        () => {
          expect(screen.getByText(/Repair Timeline/i)).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Check for phase name
      expect(
        screen.getByText(/Immediate Actions \(0-30 days\)/i),
      ).toBeInTheDocument();

      // Check for expected score range
      expect(screen.getByText(/640 - 658/i)).toBeInTheDocument();
    });

    it("should display strategy optimizations", async () => {
      renderWithProviders(<AICreditRepairStrategy />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Recommended Strategies/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Check for strategy name
      expect(
        screen.getByText(/Dispute-led repair/i),
      ).toBeInTheDocument();

      // No success rate on a strategy.
      expect(screen.queryAllByText(/% success/i)).toHaveLength(0);

      // Check for expected outcome
      expect(
        screen.getByText(/inaccurate items are corrected or removed/i),
      ).toBeInTheDocument();
    });

    it("should display risk factors", async () => {
      renderWithProviders(<AICreditRepairStrategy />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Risk Factors to Consider/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Check for risk factor
      expect(
        screen.getByText(/Bureau may verify the collection as reported/i),
      ).toBeInTheDocument();
    });
  });

  describe("User Interactions", () => {
    it("should toggle expand/collapse", async () => {
      renderWithProviders(<AICreditRepairStrategy />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Plan Summary/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Find the toggle button (it's the only button in the component)
      const toggleButton = screen.getByRole("button");

      // Content should be visible initially
      expect(screen.getByText(/Quick Wins/i)).toBeInTheDocument();

      // Use fireEvent instead of user.click to avoid MouseEvent polyfill issues
      fireEvent.click(toggleButton);

      // Content should be hidden after click
      await waitFor(() => {
        expect(screen.queryByText(/Quick Wins/i)).not.toBeInTheDocument();
      });
    });

    it("should display difficulty indicators", async () => {
      renderWithProviders(<AICreditRepairStrategy />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Priority Repair Actions/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Check for difficulty level (medium from mock data) - use getAllByText since it appears twice
      const difficultyElements = screen.getAllByText(/medium/i);
      expect(difficultyElements.length).toBeGreaterThan(0);
    });
  });

  describe("Error Handling", () => {
    it("should display error state when API fails", async () => {
      server.use(
        rest.get(
          "http://localhost/api/financial/credit-repair/ai-strategy",
          (req, res, ctx) => {
            return res(
              ctx.status(500),
              ctx.json({ error: "Failed to fetch credit repair strategy" }),
            );
          },
        ),
      );

      renderWithProviders(<AICreditRepairStrategy />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Error loading AI repair strategy/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Check for retry button
      expect(
        screen.getByRole("button", { name: /retry/i }),
      ).toBeInTheDocument();
    });
  });
});
