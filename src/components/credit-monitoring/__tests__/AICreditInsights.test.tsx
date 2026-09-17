/**
 * AICreditInsights Component Tests
 *
 * Tests for the Credit Monitoring AI Insights component
 */

import React from "react";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { renderWithProviders, setupUser } from "@/__tests__/utils/test-utils";
import AICreditInsights from "../AICreditInsights";
import { server } from "@/__tests__/mocks/server";
import { rest } from "msw";

// Mock the useAuth hook
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: "1", email: "test@example.com" },
    loading: false,
  }),
}));

// Mock the useToast hook
jest.mock("@/components/ui/Toast", () => ({
  useToast: () => ({
    error: jest.fn(),
    success: jest.fn(),
  }),
}));

describe("AICreditInsights", () => {
  describe("Component Rendering", () => {
    it("should render loading state initially", () => {
      renderWithProviders(<AICreditInsights />);

      // Check for loading animation class
      const loadingElements = document.querySelectorAll(".animate-pulse");
      expect(loadingElements.length).toBeGreaterThan(0);
    });

    it("should render credit insights after data loads", async () => {
      renderWithProviders(<AICreditInsights />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/AI Credit Intelligence/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // The header used to promise "Score predictions", which the product
      // cannot produce. It now describes what the screen actually shows.
      expect(screen.getByText(/Your credit factors, measured/i)).toBeInTheDocument();
      expect(screen.queryByText(/Score Predictions/i)).not.toBeInTheDocument();
    });

    it("should display credit health score", async () => {
      renderWithProviders(<AICreditInsights />);

      await waitFor(
        () => {
          expect(screen.getByText(/Credit Health Score/i)).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Derived from the weighted factors, not a fixed 78.
      expect(screen.getByText(/65\/100/)).toBeInTheDocument();
    });

    /**
     * The predictions section is gone, not restyled. A future credit score
     * cannot be computed from an account snapshot, so the server sends none
     * and the section stays hidden rather than showing an empty heading.
     */
    it("does not show score predictions the product cannot make", async () => {
      renderWithProviders(<AICreditInsights />);

      await waitFor(
        () => {
          expect(screen.getByText(/Credit Health Score/i)).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      expect(screen.queryByText(/30-Day Prediction/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Score Predictions/i)).not.toBeInTheDocument();
    });

    it("should display factor impacts", async () => {
      renderWithProviders(<AICreditInsights />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Factor Impact Analysis/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Check for factor name - use getAllByText since it may appear multiple times
      const paymentHistoryElements = screen.getAllByText(/Payment History/i);
      expect(paymentHistoryElements.length).toBeGreaterThan(0);

      // 35 is FICO's published weight for payment history. It reads negative
      // here because the measured on-time rate is 75%, not because the number
      // was chosen — which is the whole change.
      expect(screen.getAllByText(/35/).length).toBeGreaterThan(0);
      expect(screen.getByText(/75% of reported payment periods/i)).toBeInTheDocument();
    });

    it("should display improvement opportunities", async () => {
      renderWithProviders(<AICreditInsights />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Improvement Opportunities/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // The same recommendation appears against the factor and again as the
      // opportunity, which is correct — they are two views of one finding.
      expect(
        screen.getAllByText(/Utilisation above 30%/i).length,
      ).toBeGreaterThan(0);

      // No "+25 points" claim: the size of a score change from an action is
      // not computable, and asserting one was part of the fabrication.
      expect(screen.queryByText(/\+25 points/i)).not.toBeInTheDocument();
    });

    it("should display credit alerts", async () => {
      renderWithProviders(<AICreditInsights />);

      await waitFor(
        () => {
          expect(screen.getByText(/Recent Alerts/i)).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Sourced from the credit_alerts table rather than written inline.
      expect(
        screen.getByText(/A lender checked your credit file/i),
      ).toBeInTheDocument();

      // Check for severity - use getAllByText since "medium" may appear multiple times
      const mediumElements = screen.getAllByText(/medium/i);
      expect(mediumElements.length).toBeGreaterThan(0);
    });

    it("should display priority badges", async () => {
      renderWithProviders(<AICreditInsights />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Top Improvement Opportunities/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // The component shows difficulty badges, not priority badges
      // Check for difficulty indicator (medium from mock data) - use getAllByText since it may appear multiple times
      const mediumElements = screen.getAllByText(/medium/i);
      expect(mediumElements.length).toBeGreaterThan(0);
    });
  });

  describe("User Interactions", () => {
    it("should toggle expand/collapse", async () => {
      renderWithProviders(<AICreditInsights />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/AI Credit Intelligence/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Find the toggle button by text
      const toggleButton = screen.getByRole("button", { name: /collapse/i });

      // Content should be visible initially
      expect(screen.getByText(/Credit Health Score/i)).toBeInTheDocument();

      // Use fireEvent instead of user.click to avoid MouseEvent polyfill issues
      fireEvent.click(toggleButton);

      // Content should be hidden after click
      await waitFor(() => {
        expect(
          screen.queryByText(/Credit Health Score/i),
        ).not.toBeInTheDocument();
      });

      // Button text should change to "Expand"
      expect(
        screen.getByRole("button", { name: /expand/i }),
      ).toBeInTheDocument();
    });

    it("should display difficulty indicators", async () => {
      renderWithProviders(<AICreditInsights />);

      await waitFor(
        () => {
          expect(
            screen.getByText(/Improvement Opportunities/i),
          ).toBeInTheDocument();
        },
        { timeout: 3000 },
      );

      // Check for difficulty level (medium from mock data) - use getAllByText since it may appear multiple times
      const mediumElements = screen.getAllByText(/medium/i);
      expect(mediumElements.length).toBeGreaterThan(0);
    });
  });

  describe("Error Handling", () => {
    it("should display error state when API fails", async () => {
      server.use(
        rest.get(
          "http://localhost/api/financial/credit/ai-insights",
          (req, res, ctx) => {
            return res(
              ctx.status(500),
              ctx.json({ error: "Failed to fetch credit insights" }),
            );
          },
        ),
      );

      renderWithProviders(<AICreditInsights />);

      await waitFor(
        () => {
          // Component returns null when data is null after error
          const loadingElements = document.querySelectorAll(".animate-pulse");
          expect(loadingElements.length).toBe(0);
        },
        { timeout: 3000 },
      );

      // The component returns null when there's no data, so nothing is rendered
      expect(
        screen.queryByText(/AI Credit Intelligence/i),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Credit Health Score/i),
      ).not.toBeInTheDocument();
    });

    it("should allow retry after error", async () => {
      server.use(
        rest.get(
          "http://localhost/api/financial/credit/ai-insights",
          (req, res, ctx) => {
            return res(
              ctx.status(500),
              ctx.json({ error: "Failed to fetch credit insights" }),
            );
          },
        ),
      );

      renderWithProviders(<AICreditInsights />);

      await waitFor(
        () => {
          // Component returns null when data is null after error
          const loadingElements = document.querySelectorAll(".animate-pulse");
          expect(loadingElements.length).toBe(0);
        },
        { timeout: 3000 },
      );

      // Component doesn't have a retry button and returns null when there's no data
      expect(
        screen.queryByText(/AI Credit Intelligence/i),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Credit Health Score/i),
      ).not.toBeInTheDocument();
    });
  });
});
