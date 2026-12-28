import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import type { Portfolio } from "@/lib/investments/types/investment.types";
import AssetAllocationDemoPage from "../page";

let mockPortfolio: Portfolio | undefined;
jest.mock(
  "@/components/investments/allocation/AssetAllocationPanel",
  () =>
    function Panel(props: { portfolio: Portfolio; onRebalance?: unknown }) {
      mockPortfolio = props.portfolio;
      return <p>{props.onRebalance ? "trades" : "no trades"}</p>;
    },
);

it("labels the portfolio as made up and offers no trade button", () => {
  render(<AssetAllocationDemoPage />);

  expect(screen.getAllByRole("main")).toHaveLength(1);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    "Asset allocation example",
  );
  expect(screen.getByText(/made-up portfolio/)).toBeInTheDocument();
  expect(screen.getByText("no trades")).toBeInTheDocument();
});

it("computes every total from the listed holdings", () => {
  render(<AssetAllocationDemoPage />);
  const sum = (xs: { weight: number }[]) =>
    xs.reduce((total, x) => total + x.weight, 0);

  expect(mockPortfolio?.totalValue).toBe(33250);
  expect(mockPortfolio?.totalCost).toBe(30000);
  expect(sum(mockPortfolio?.holdings ?? [])).toBeCloseTo(1);
  expect(sum(mockPortfolio?.assetAllocation ?? [])).toBeCloseTo(1);
  expect(sum(mockPortfolio?.sectorAllocation ?? [])).toBeCloseTo(1);
});
