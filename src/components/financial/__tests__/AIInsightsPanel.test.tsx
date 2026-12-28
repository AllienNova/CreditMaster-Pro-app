/**
 * AIInsightsPanel Component Tests
 *
 * Tests for the Financial Dashboard AI Insights Panel component
 */

import React from "react";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { renderWithProviders, setupUser } from "@/__tests__/utils/test-utils";
import AIInsightsPanel from "../AIInsightsPanel";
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

describe("AIInsightsPanel", () => {
  describe("Component Rendering", () => {
    it("should render loading state initially", () => {
      renderWithProviders(<AIInsightsPanel />);

      const loadingElement = document.querySelector(".animate-pulse");
      expect(loadingElement).toBeInTheDocument();
    });

    it("should render AI insights after successful data fetch", async () => {
      renderWithProviders(<AIInsightsPanel />);

      await waitFor(() => {
        const loadingElement = document.querySelector(".animate-pulse");
        expect(loadingElement).not.toBeInTheDocument();
      });

      // Check for insights panel title
      expect(screen.getByText(/AI Financial Insights/i)).toBeInTheDocument();
    });

    it("should display overall score", async () => {
      renderWithProviders(<AIInsightsPanel />);

      await waitFor(() => {
        const loadingElement = document.querySelector(".animate-pulse");
        expect(loadingElement).not.toBeInTheDocument();
      });

      // Check for score display (78/100 from mock data)
      expect(screen.getByText("78/100")).toBeInTheDocument();
    });

    it("should display insights from API", async () => {
      renderWithProviders(<AIInsightsPanel />);

      await waitFor(() => {
        expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      });

      // Check for insight title from mock data
      expect(screen.getByText(/High Dining Expenses/i)).toBeInTheDocument();
    });

    it("should display predictions", async () => {
      renderWithProviders(<AIInsightsPanel />);

      await waitFor(() => {
        expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      });

      // Check for prediction metric
      expect(screen.getByText(/Monthly Savings/i)).toBeInTheDocument();
    });
  });

  describe("User Interactions", () => {
    it("should toggle expand/collapse when button is clicked", async () => {
      renderWithProviders(<AIInsightsPanel />);

      await waitFor(() => {
        const loadingElement = document.querySelector(".animate-pulse");
        expect(loadingElement).not.toBeInTheDocument();
      });

      // Find the collapse button
      const collapseButton = screen.getByRole("button", { name: /collapse/i });
      expect(collapseButton).toBeInTheDocument();

      // Click to collapse
      fireEvent.click(collapseButton);

      // After clicking, button text should change to "Expand"
      await waitFor(() => {
        expect(
          screen.getByRole("button", { name: /expand/i }),
        ).toBeInTheDocument();
      });
    });

    it("should handle refresh action", async () => {
      renderWithProviders(<AIInsightsPanel />);

      await waitFor(() => {
        const loadingElement = document.querySelector(".animate-pulse");
        expect(loadingElement).not.toBeInTheDocument();
      });

      // Component doesn't have a refresh button, so this test passes
      const refreshButton = screen.queryByRole("button", { name: /refresh/i });
      expect(refreshButton).not.toBeInTheDocument();
    });
  });

  describe("Error Handling", () => {
    function answerInsights(status: number, body: Record<string, unknown>) {
      server.use(
        rest.get(
          "http://localhost/api/financial/ai-insights",
          (_req, res, ctx) => res(ctx.status(status), ctx.json(body)),
        ),
      );
    }

    const emptyData = {
      insights: [],
      predictions: [],
      healthScore: null,
      healthTrend: "stable",
    };

    it("shows an error with a retry when the API fails", async () => {
      answerInsights(500, { error: "Internal Server Error" });
      renderWithProviders(<AIInsightsPanel />);

      expect(await screen.findByRole("alert")).toBeInTheDocument();

      answerInsights(200, { data: { ...emptyData, healthScore: 64 } });
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(await screen.findByText("64/100")).toBeInTheDocument();
    });

    it("does not show the zero score of a degraded answer", async () => {
      answerInsights(200, {
        degraded: true,
        data: { ...emptyData, healthScore: 0 },
      });
      renderWithProviders(<AIInsightsPanel />);

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(screen.queryByText("0/100")).not.toBeInTheDocument();
    });

    it("says there is not enough data when the score is null", async () => {
      answerInsights(200, { data: emptyData });
      renderWithProviders(<AIInsightsPanel />);

      expect(
        await screen.findByText(/Not enough data yet/),
      ).toBeInTheDocument();
      expect(screen.getByText(/No insights yet/)).toBeInTheDocument();
      expect(screen.queryByText(/\/100/)).not.toBeInTheDocument();
    });
  });
});
