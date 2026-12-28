/** Portfolio analytics: real figures, and each section fails on its own. */
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true },
}));
const mockGet = jest.fn();
jest.mock("../../services/api/client", () => ({
  api: { get: (path: string) => mockGet(path) },
}));

import { router } from "expo-router";
import AnalyticsScreen from "../../../app/investments/analytics";

const ok = (data: unknown) => ({ success: true, data });
const refused = (code: number, reason?: string) => ({
  success: false,
  error: { code: `HTTP_${code}`, message: "no", details: { reason } },
});
const risk = {
  valueAtRisk: { var95: 412.4 },
  conditionalVaR: { cvar95: 580 },
  maxDrawdown: 0.123,
  volatility: { annualized: 0.182 },
  beta: null,
  sharpeRatio: 0.75,
  metadata: { riskFreeRate: 0.04, benchmark: "SPY", observedDays: 98 },
};

let answers: Record<string, unknown>;
beforeEach(() => {
  jest.clearAllMocks();
  answers = {
    "portfolio/default": ok({ portfolioId: "p1" }),
    "analytics/risk": ok(risk),
    "analytics/diversification": ok({
      numberOfHoldings: 2,
      largestHolding: { symbol: "AAA", allocation: 75 },
      top5Allocation: 100,
      numberOfSectors: 1,
      sectors: [
        { sector: "real_estate", allocation: 75 },
        { sector: "unclassified", allocation: 25 },
      ],
    }),
    "analytics/correlation": ok({
      correlations: [
        { symbol1: "AAA", symbol2: "BBB", correlation: 0.2 },
        { symbol1: "AAA", symbol2: "CCC", correlation: -0.83 },
      ],
    }),
    "analytics/rebalance": ok({
      equalAllocation: 50,
      holdings: [
        { symbol: "AAA", value: 7500, allocation: 75, differenceValue: 2500 },
        { symbol: "BBB", value: 2500, allocation: 25, differenceValue: -2500 },
      ],
    }),
  };
  mockGet.mockImplementation(async (path: string) => {
    const key = Object.keys(answers).find((name) => path.includes(name)) ?? "";
    return answers[key];
  });
});
const paths = () => mockGet.mock.calls.map(([path]) => path as string);

it("shows the account's figures, with dollars as dollars", async () => {
  render(<AnalyticsScreen />);
  expect(await screen.findByText("$412")).toBeTruthy();
  expect(screen.getByText("12.3%")).toBeTruthy();
  expect(screen.getByText("Not available")).toBeTruthy();
  expect(screen.getByText(/98 days of past prices/)).toBeTruthy();
  expect(await screen.findByText("Real estate")).toBeTruthy();
  expect(screen.getByText("Sector not known")).toBeTruthy();
  expect(await screen.findByText("$7,500, $2,500 above an equal share")).toBeTruthy();
  expect(screen.queryByText(/\bbuy\b|\bsell\b|out of 100/i)).toBeNull();
  expect(paths().filter((path) => path.includes("analytics/")).every((path) => path.includes("portfolioId=p1"))).toBe(true);
});

it("lists the strongest link first, whichever way it runs", async () => {
  render(<AnalyticsScreen />);
  await screen.findByText("AAA and CCC");
  expect(screen.getAllByText(/ and (BBB|CCC)$/).map((node) => node.props.children)).toEqual(["AAA and CCC", "AAA and BBB"]);
});

it("keeps the other sections when one cannot answer and one fails", async () => {
  answers["analytics/correlation"] = refused(422, "insufficient_holdings");
  answers["analytics/risk"] = refused(500);
  render(<AnalyticsScreen />);
  expect(await screen.findByText("Risk could not be loaded.")).toBeTruthy();
  expect(await screen.findByText(/needs at least two/)).toBeTruthy();
  expect(await screen.findByText("Real estate")).toBeTruthy();

  answers["analytics/risk"] = ok(risk);
  fireEvent.press(screen.getByText("Try Again"));
  expect(await screen.findByText("$412")).toBeTruthy();
});

it("asks for the chosen period and marks it", async () => {
  render(<AnalyticsScreen />);
  fireEvent.press(await screen.findByRole("button", { name: "3 months" }));
  await waitFor(() => expect(paths().filter((path) => path.includes("timeHorizon=3M"))).toHaveLength(2));
  expect(screen.getByRole("button", { name: "3 months" }).props.accessibilityState.selected).toBe(true);
  await screen.findByText("$412");
});

it.each([
  ["no portfolio", "portfolio/default", ok({ portfolioId: null })],
  ["no holdings", "analytics/diversification", refused(404)],
])("offers to add a holding when there is %s", async (_name, key, answer) => {
  answers[key] = answer;
  render(<AnalyticsScreen />);
  fireEvent.press(await screen.findByText("Add a Holding"));
  expect(router.push).toHaveBeenCalledWith("/investments/add-holding");
});

it("does not call a failed lookup an empty portfolio", async () => {
  answers["portfolio/default"] = refused(500);
  render(<AnalyticsScreen />);
  expect(await screen.findByText("Your portfolio could not be loaded.")).toBeTruthy();
  expect(screen.queryByText("No holdings yet")).toBeNull();
});
