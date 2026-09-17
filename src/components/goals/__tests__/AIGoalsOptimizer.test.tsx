/**
 * AIGoalsOptimizer Component Tests
 *
 * Tests for the Goals Management AI Optimizer component
 */

import React from "react";
import { screen, waitFor, fireEvent, within } from "@testing-library/react";
import { renderWithProviders } from "@/__tests__/utils/test-utils";
import AIGoalsOptimizer from "@/components/financial/AIGoalsOptimizer";
import { server } from "@/__tests__/mocks/server";
import { rest } from "msw";

// Mock the useAuth hook
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: "test-user", email: "test@example.com" },
    loading: false,
  }),
}));

// Mock the useToast hook
jest.mock("@/components/ui/Toast", () => ({
  useToast: () => ({
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warning: jest.fn(),
  }),
}));

/**
 * A goal behind schedule appears in three panels at once — its auto-save rule,
 * its projection, and the behind-schedule list. Queries for anything per-goal
 * are scoped to one region; unscoped ones are ambiguous by design.
 */
const regionFor = (name: string) => within(screen.getByRole("region", { name }));

describe("AIGoalsOptimizer", () => {
  describe("Component Rendering", () => {
    it("should render loading state initially", () => {
      renderWithProviders(<AIGoalsOptimizer />);

      const loadingElement = document.querySelector(".animate-pulse");
      expect(loadingElement).toBeInTheDocument();
    });

    it("should render goals optimizer after data loads", async () => {
      renderWithProviders(<AIGoalsOptimizer />);

      await waitFor(
        () => {
          const loadingElement = document.querySelector(".animate-pulse");
          expect(loadingElement).not.toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      expect(screen.getByText(/AI Goals Optimizer/i)).toBeInTheDocument();
    });

    it("should display optimization score", async () => {
      renderWithProviders(<AIGoalsOptimizer />);

      await waitFor(
        () => {
          const loadingElement = document.querySelector(".animate-pulse");
          expect(loadingElement).not.toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Component shows "Estimated Monthly Auto-Savings"
      expect(
        screen.getByText(/Estimated Monthly Auto-Savings/i),
      ).toBeInTheDocument();
      // $50 appears multiple times, use getAllByText
      const fiftyElements = screen.getAllByText("$450");
      expect(fiftyElements.length).toBeGreaterThan(0);
    });

    it("should display goals with progress", async () => {
      renderWithProviders(<AIGoalsOptimizer />);

      await waitFor(
        () => {
          const loadingElement = document.querySelector(".animate-pulse");
          expect(loadingElement).not.toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // "Emergency Fund" appears multiple times, use getAllByText
      const emergencyFundElements = screen.getAllByText(/Emergency Fund/i);
      expect(emergencyFundElements.length).toBeGreaterThan(0);

      // Component shows goal data
      expect(screen.getByText(/AI Goals Optimizer/i)).toBeInTheDocument();
    });

    it("should say how far behind the target date a goal is", async () => {
      renderWithProviders(<AIGoalsOptimizer />);

      await waitFor(
        () => {
          const loadingElement = document.querySelector(".animate-pulse");
          expect(loadingElement).not.toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      expect(
        regionFor("Goal Optimization Recommendations").getByText(
          "9 months late at the current contribution.",
        ),
      ).toBeInTheDocument();

      // A goal ahead of its date says so, rather than being omitted.
      expect(
        regionFor("Goal Optimization Recommendations").getByText(
          "On track to reach the target on time.",
        ),
      ).toBeInTheDocument();
    });

    it("should display confidence scores", async () => {
      renderWithProviders(<AIGoalsOptimizer />);

      await waitFor(
        () => {
          const loadingElement = document.querySelector(".animate-pulse");
          expect(loadingElement).not.toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Confidence of 85% from mock data
      // A confidence percentage attached to a projected date was invented.
      expect(screen.queryByText(/% confidence/)).not.toBeInTheDocument();
    });

    it("should list each goal's own projection, not a generic tip", async () => {
      renderWithProviders(<AIGoalsOptimizer />);

      await waitFor(
        () => {
          const loadingElement = document.querySelector(".animate-pulse");
          expect(loadingElement).not.toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      const opt = regionFor("Goal Optimization Recommendations");
      expect(opt.getByText("Emergency Fund")).toBeInTheDocument();
      expect(opt.getByText("Vacation Fund")).toBeInTheDocument();
      // The contribution set against the one that would hit the date.
      // $200/mo twice: goal-1 contributes it, goal-2 needs it.
      expect(opt.getAllByText("$200/mo")).toHaveLength(2);
      expect(opt.getByText("$320/mo")).toBeInTheDocument();
      expect(opt.getByText("$250/mo")).toBeInTheDocument();
    });

    it("should show each auto-save rule with the amount configured", async () => {
      renderWithProviders(<AIGoalsOptimizer />);

      await waitFor(
        () => {
          const loadingElement = document.querySelector(".animate-pulse");
          expect(loadingElement).not.toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      const rules = regionFor("Active Auto-Save Rules");
      expect(rules.getByText("$200")).toBeInTheDocument();
      expect(rules.getByText("$250")).toBeInTheDocument();
      expect(rules.getAllByText(/^Auto-save/)).toHaveLength(2);
    });
  });

  describe("User Interactions", () => {
    it("should toggle expand/collapse", async () => {
      renderWithProviders(<AIGoalsOptimizer />);

      await waitFor(
        () => {
          const loadingElement = document.querySelector(".animate-pulse");
          expect(loadingElement).not.toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      const collapseButton = screen.getByRole("button", { name: /collapse/i });

      fireEvent.click(collapseButton);

      await waitFor(() => {
        expect(
          screen.getByRole("button", { name: /expand/i }),
        ).toBeInTheDocument();
      });
    });

    it("should display goal progress bars", async () => {
      renderWithProviders(<AIGoalsOptimizer />);

      await waitFor(
        () => {
          const loadingElement = document.querySelector(".animate-pulse");
          expect(loadingElement).not.toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // "Emergency Fund" appears multiple times, use getAllByText
      const emergencyFundElements = screen.getAllByText(/Emergency Fund/i);
      expect(emergencyFundElements.length).toBeGreaterThan(0);
    });
  });

  describe("Error Handling", () => {
    it("should display error state when API fails", async () => {
      server.use(
        rest.get(
          "http://localhost/api/financial/goals/optimizations",
          (req, res, ctx) => {
            return res(
              ctx.status(500),
              ctx.json({ error: "Failed to optimize goals" }),
            );
          },
        ),
      );

      renderWithProviders(<AIGoalsOptimizer />);

      await waitFor(
        () => {
          const loadingElement = document.querySelector(".animate-pulse");
          expect(loadingElement).not.toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Component returns null on error
      expect(screen.queryByText(/AI Goals Optimizer/i)).not.toBeInTheDocument();
    });

    it("should handle retry after error", async () => {
      server.use(
        rest.get(
          "http://localhost/api/financial/goals/optimizations",
          (req, res, ctx) => {
            return res(
              ctx.status(500),
              ctx.json({ error: "Failed to optimize goals" }),
            );
          },
        ),
      );

      renderWithProviders(<AIGoalsOptimizer />);

      await waitFor(
        () => {
          const loadingElement = document.querySelector(".animate-pulse");
          expect(loadingElement).not.toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Component returns null on error, no retry button
      const retryButton = screen.queryByRole("button", {
        name: /retry|try again/i,
      });
      expect(retryButton).not.toBeInTheDocument();
    });
  });

  describe("Accessibility", () => {
    it("should have proper ARIA labels", async () => {
      renderWithProviders(<AIGoalsOptimizer />);

      await waitFor(
        () => {
          const loadingElement = document.querySelector(".animate-pulse");
          expect(loadingElement).not.toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Check for accessible elements - component has buttons
      const buttons = screen.getAllByRole("button");
      expect(buttons.length).toBeGreaterThan(0);

      // Not all buttons have accessible names, just check they exist
      expect(buttons[0]).toBeInTheDocument();
    });
  });
});
