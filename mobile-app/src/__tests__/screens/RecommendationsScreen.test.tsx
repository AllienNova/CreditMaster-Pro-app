/**
 * recommendations/index — real actions, and no "AI" claim.
 *
 * The screen rendered AI_RECOMMENDATIONS under the heading "AI Analysis
 * Complete". Two things were wrong beyond the invented list:
 *
 *   1. A local `Recommendation` interface SHADOWED the shared one with
 *      different fields — `category`, `impact`, `timeframe`, `action`, `route`
 *      against the shared `userId`, `type`, `potentialImpact`, `actionUrl`,
 *      `expiresAt`, `dismissed`. That is why an invented list typechecked:
 *      the local type described the fixture, so nothing could compare this
 *      screen to a route. audit:shadow-types now catches exactly this.
 *
 *   2. The fixed category chips were credit / debt / savings / protection.
 *      The service's categories are payment / utilization / age / mix /
 *      inquiry, so every chip would have filtered a real payload to nothing.
 *
 * The real source is GET /api/credit-builder/recommendations, derived from the
 * caller's own credit-builder score. It is NOT AI generated — every action
 * carries `aiGenerated: false`, and the service used to make a billable AI
 * call and discard the response.
 */

import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react-native";

const mockGetAll = jest.fn();
jest.mock("../../services/api/credit", () => ({
  creditBuilderRecommendationsApi: { getAll: (...a: unknown[]) => mockGetAll(...a) },
}));

// expo-router is mocked globally in jest.setup.js.

import RecommendationsScreen from "../../../app/recommendations/index";

/** Exactly CreditStep (src/lib/credit-builder/general-steps.ts). */
function action(over: Record<string, unknown> = {}) {
  return {
    id: "a1",
    category: "payment",
    title: "Set Up Autopay",
    description: "Enable automatic payments to never miss a due date",
    ...over,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGetAll.mockResolvedValue({
    success: true,
    data: {
      recommendations: [
        action(),
        action({
          id: "a2",
          category: "mix",
          title: "Diversify Your Credit Mix",
        }),
      ],
    },
  });
});

describe("recommendations/index", () => {
  it("fetches on mount instead of rendering a fixture", async () => {
    render(<RecommendationsScreen />);
    await waitFor(() => expect(mockGetAll).toHaveBeenCalled());
  });

  it("renders the real actions", async () => {
    render(<RecommendationsScreen />);
    expect(await screen.findByText("Set Up Autopay")).toBeTruthy();
    expect(screen.getByText("Diversify Your Credit Mix")).toBeTruthy();
  });

  it("claims neither AI nor a plan made for this member", async () => {
    // Every action carries aiGenerated: false, and two go to everybody.
    render(<RecommendationsScreen />);
    await screen.findByText("Set Up Autopay");
    expect(screen.queryByText(/\bAI\b|personali[sz]ed/)).toBeNull();
    expect(screen.getByText(/General steps for building credit/)).toBeTruthy();
  });

  it("shows no point gain, impact band or timeframe", async () => {
    // All three are constants typed into credit-builder-service.ts. They were
    // shown, and added up, as if somebody had worked them out for the member.
    render(<RecommendationsScreen />);
    await screen.findByText("Set Up Autopay");
    for (const invented of [/\+\d/, /\bpts\b/, /^high$/i, "1 day", /NaN/]) {
      expect(screen.queryByText(invented)).toBeNull();
    }
  });

  it("shows it is loading, and refreshes on demand", async () => {
    render(<RecommendationsScreen />);
    expect(screen.getByRole("progressbar")).toBeTruthy();
    fireEvent.press(await screen.findByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(mockGetAll).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Set Up Autopay")).toBeTruthy();
  });

  describe("category chips", () => {
    it("offers the categories the payload actually uses", async () => {
      render(<RecommendationsScreen />);
      await screen.findByText("Set Up Autopay");
      expect(screen.getByTestId("category-chip-payment")).toBeTruthy();
      expect(screen.getByTestId("category-chip-mix")).toBeTruthy();
    });

    it("no longer offers chips that match nothing", async () => {
      // credit / debt / savings / protection are not categories this service
      // emits, so each one filtered a real payload to an empty list.
      render(<RecommendationsScreen />);
      await screen.findByText("Set Up Autopay");
      for (const dead of ["credit", "debt", "savings", "protection"]) {
        expect(screen.queryByTestId(`category-chip-${dead}`)).toBeNull();
      }
    });

    it("filters to the chosen category", async () => {
      render(<RecommendationsScreen />);
      await screen.findByText("Set Up Autopay");

      fireEvent.press(screen.getByTestId("category-chip-mix"));
      await waitFor(() => expect(screen.queryByText("Set Up Autopay")).toBeNull());
      expect(screen.getByText("Diversify Your Credit Mix")).toBeTruthy();
      expect(
        screen.getByRole("radio", { name: "Credit mix" }).props
          .accessibilityState.selected,
      ).toBe(true);
    });
  });

  describe("honest states", () => {
    it("distinguishes a failed read from having no recommendations", async () => {
      mockGetAll.mockResolvedValue({ success: false, error: { message: "boom" } });
      render(<RecommendationsScreen />);
      expect(
        await screen.findByText(/could not load your recommendations/i),
      ).toBeTruthy();
      expect(screen.queryByText(/No recommendations yet/i)).toBeNull();
    });

    it("treats a thrown or unreadable answer as a failure", async () => {
      mockGetAll.mockRejectedValueOnce(new Error("offline"));
      render(<RecommendationsScreen />);
      await screen.findByText(/could not load your recommendations/i);
      mockGetAll.mockResolvedValueOnce({ success: true, data: {} });
      fireEvent.press(screen.getByText("Try again"));
      await waitFor(() => expect(mockGetAll).toHaveBeenCalledTimes(2));
      expect(
        await screen.findByText(/could not load your recommendations/i),
      ).toBeTruthy();
    });

    it("retries on demand", async () => {
      mockGetAll.mockResolvedValueOnce({ success: false, error: { message: "boom" } });
      render(<RecommendationsScreen />);
      await screen.findByText(/could not load your recommendations/i);

      fireEvent.press(screen.getByText("Try again"));
      await waitFor(() => expect(mockGetAll).toHaveBeenCalledTimes(2));
      expect(await screen.findByText("Set Up Autopay")).toBeTruthy();
    });

    it("says so when there are none", async () => {
      mockGetAll.mockResolvedValue({ success: true, data: { recommendations: [] } });
      render(<RecommendationsScreen />);
      expect(await screen.findByText(/No recommendations yet/i)).toBeTruthy();
    });
  });
});
