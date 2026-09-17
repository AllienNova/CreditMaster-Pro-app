/**
 * Tests for portfolio insights.
 *
 * The point of this module is that everything it returns is arithmetic on real
 * holdings. These tests pin the arithmetic, and pin the boundaries where the
 * arithmetic is undefined — an empty portfolio, a zero-value portfolio — so
 * those cannot silently become a confident-looking zero.
 */

import {
  analysePortfolio,
  concentrationIndex,
  valueOf,
  type InsightHolding,
} from "../portfolio-insights";

const holding = (over: Partial<InsightHolding> = {}): InsightHolding => ({
  symbol: "AAPL",
  name: "Apple Inc.",
  assetType: "stock",
  sector: "Technology",
  quantity: 10,
  averageCost: 100,
  currentPrice: 150,
  currentValue: 1500,
  ...over,
});

describe("valueOf", () => {
  it("uses the stored market value when present", () => {
    expect(valueOf(holding({ currentValue: 1234 }))).toBe(1234);
  });

  it("falls back to quantity x price when value is absent", () => {
    expect(valueOf(holding({ currentValue: null, currentPrice: 20, quantity: 5 }))).toBe(100);
  });

  it("falls back to cost when no price is known, rather than to zero", () => {
    // Treating an unpriced holding as worthless would understate the whole
    // portfolio and flatter every concentration figure.
    expect(
      valueOf(holding({ currentValue: null, currentPrice: null, quantity: 4, averageCost: 25 })),
    ).toBe(100);
  });
});

describe("concentrationIndex", () => {
  it("is 10000 for a single position", () => {
    expect(concentrationIndex([100])).toBe(10000);
  });

  it("falls as positions spread out", () => {
    expect(concentrationIndex([50, 50])).toBe(5000);
    expect(concentrationIndex([25, 25, 25, 25])).toBe(2500);
    expect(concentrationIndex(Array(20).fill(5))).toBe(500);
  });
});

describe("analysePortfolio", () => {
  it("returns zeros and no risk claims for an empty portfolio", () => {
    const result = analysePortfolio([]);
    expect(result.holdingCount).toBe(0);
    expect(result.totalValue).toBe(0);
    // No holdings means no basis for a risk assessment, so it asserts none.
    expect(result.riskFactors).toEqual([]);
    expect(result.observations).toEqual([]);
    expect(result.healthScore).toBe(0);
  });

  it("totals value and cost, and reports unrealised gain", () => {
    const result = analysePortfolio([
      holding({ symbol: "AAPL", quantity: 10, averageCost: 100, currentValue: 1500 }),
      holding({ symbol: "MSFT", quantity: 5, averageCost: 200, currentValue: 1300 }),
    ]);
    expect(result.totalValue).toBe(2800);
    expect(result.totalCost).toBe(2000);
    expect(result.unrealisedGain).toBe(800);
    expect(result.unrealisedGainPercent).toBe(40);
  });

  it("names the largest position and its real share", () => {
    const result = analysePortfolio([
      holding({ symbol: "AAPL", currentValue: 7000 }),
      holding({ symbol: "MSFT", currentValue: 2000 }),
      holding({ symbol: "TSLA", currentValue: 1000 }),
    ]);
    expect(result.largestPositionSymbol).toBe("AAPL");
    expect(result.largestPositionPercent).toBe(70);
  });

  it("groups by the stored sector, not an inferred one", () => {
    const result = analysePortfolio([
      holding({ symbol: "AAPL", sector: "Technology", currentValue: 6000 }),
      holding({ symbol: "MSFT", sector: "Technology", currentValue: 2000 }),
      holding({ symbol: "JNJ", sector: "Healthcare", currentValue: 2000 }),
    ]);
    expect(result.sectorAllocations[0]).toMatchObject({
      assetClass: "Technology",
      currentAllocation: 80,
    });
    expect(result.sectorAllocations[1]).toMatchObject({
      assetClass: "Healthcare",
      currentAllocation: 20,
    });
  });

  it("labels a missing sector rather than guessing one", () => {
    const result = analysePortfolio([holding({ sector: null })]);
    expect(result.sectorAllocations[0].assetClass).toBe("Unclassified");
    // An unclassified holding must not produce a sector-concentration claim.
    expect(result.observations.join(" ")).not.toMatch(/Unclassified/);
  });

  it("calls out a dominant position in words the user can act on", () => {
    const result = analysePortfolio([
      holding({ symbol: "AAPL", currentValue: 8000 }),
      holding({ symbol: "MSFT", currentValue: 2000 }),
    ]);
    expect(result.observations.join(" ")).toMatch(/AAPL is 80% of the portfolio/);
  });

  it("rates a concentrated two-holding portfolio as higher risk than a spread one", () => {
    const concentrated = analysePortfolio([
      holding({ symbol: "AAPL", currentValue: 9000 }),
      holding({ symbol: "MSFT", currentValue: 1000 }),
    ]);
    const spread = analysePortfolio(
      Array.from({ length: 20 }, (_, i) =>
        holding({
          symbol: `S${i}`,
          currentValue: 500,
          sector: i % 4 === 0 ? "Technology" : i % 4 === 1 ? "Healthcare" : i % 4 === 2 ? "Energy" : "Finance",
          assetType: i % 2 === 0 ? "stock" : "etf",
        }),
      ),
    );
    expect(concentrated.overallRisk).toBe("high");
    expect(spread.overallRisk).toBe("low");
    expect(spread.healthScore).toBeGreaterThan(concentrated.healthScore);
  });

  it("keeps the health score inside 0-100", () => {
    const many = analysePortfolio(
      Array.from({ length: 60 }, (_, i) => holding({ symbol: `S${i}`, currentValue: 100 })),
    );
    expect(many.healthScore).toBeGreaterThanOrEqual(0);
    expect(many.healthScore).toBeLessThanOrEqual(100);
  });

  it("does not divide by zero on a portfolio worth nothing", () => {
    const result = analysePortfolio([
      holding({ symbol: "DEAD", quantity: 0, averageCost: 0, currentPrice: 0, currentValue: 0 }),
    ]);
    expect(Number.isNaN(result.largestPositionPercent)).toBe(false);
    expect(Number.isNaN(result.unrealisedGainPercent)).toBe(false);
    expect(result.concentrationIndex).toBe(0);
  });
});
