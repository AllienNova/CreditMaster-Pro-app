/**
 * Portfolio observations derived from a user's actual holdings.
 *
 * ## What is here, and what is deliberately not
 *
 * Everything in this module is arithmetic on columns the database really
 * stores: quantity, average cost, current price, asset type. Concentration,
 * breadth and unrealised gain are facts about the portfolio, and stating them
 * is not advice.
 *
 * What is NOT here, and must not be added without a real data source:
 *
 * - **Price targets and buy/sell calls.** "Buy AAPL, target $195.50, 82%
 *   confidence" cannot be computed from a holdings table. The route this
 *   supports used to return exactly that, identically, to every user.
 * - **Market predictions and performance forecasts.** Nothing the system
 *   knows supports them.
 *
 * `ai-stock-analyst.ts` appears to offer these, and has 85 `Math.random()`
 * sites — wiring to it would move the fabrication rather than remove it.
 */

export interface InsightHolding {
  symbol: string;
  name?: string | null;
  assetType?: string | null;
  /**
   * A real stored column on `investment_holdings`. The fabricated version of
   * this route asserted "45% of portfolio in technology sector" to everyone;
   * this is where the true figure comes from.
   */
  sector?: string | null;
  quantity: number;
  averageCost: number;
  currentPrice?: number | null;
  currentValue?: number | null;
}

export type RiskLevel = "low" | "medium" | "high";

export interface RiskFactor {
  factor: string;
  level: RiskLevel;
  description: string;
}

export interface AllocationSlice {
  assetClass: string;
  currentAllocation: number;
  value: number;
}

export interface PortfolioInsights {
  holdingCount: number;
  totalValue: number;
  totalCost: number;
  unrealisedGain: number;
  unrealisedGainPercent: number;
  allocations: AllocationSlice[];
  sectorAllocations: AllocationSlice[];
  largestPositionPercent: number;
  largestPositionSymbol: string | null;
  /** Herfindahl-Hirschman Index over positions, 0-10000. Higher = more concentrated. */
  concentrationIndex: number;
  riskFactors: RiskFactor[];
  overallRisk: RiskLevel;
  /** 0-100. Derived from breadth and concentration only. */
  healthScore: number;
  observations: string[];
}

const round = (n: number, dp = 2) => {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
};

/** A holding's market value, falling back to cost when no price is stored. */
export function valueOf(holding: InsightHolding): number {
  if (typeof holding.currentValue === "number" && Number.isFinite(holding.currentValue)) {
    return holding.currentValue;
  }
  const price =
    typeof holding.currentPrice === "number" && Number.isFinite(holding.currentPrice)
      ? holding.currentPrice
      : holding.averageCost;
  return holding.quantity * price;
}

function labelAssetClass(assetType: string | null | undefined): string {
  const t = (assetType ?? "").trim().toLowerCase();
  if (!t) return "Unclassified";
  return t
    .split(/[_\s-]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * HHI over position weights, the standard concentration measure. 10000 is a
 * single position; an evenly-spread 20-holding portfolio is 500.
 */
export function concentrationIndex(weightsPercent: number[]): number {
  return Math.round(weightsPercent.reduce((sum, w) => sum + w * w, 0));
}

function assessRisk(
  holdingCount: number,
  largestPositionPercent: number,
  hhi: number,
  allocations: AllocationSlice[],
): { factors: RiskFactor[]; overall: RiskLevel } {
  const factors: RiskFactor[] = [];

  // Single-position concentration.
  const positionLevel: RiskLevel =
    largestPositionPercent >= 40 ? "high" : largestPositionPercent >= 20 ? "medium" : "low";
  factors.push({
    factor: "Single-position concentration",
    level: positionLevel,
    description: `The largest holding is ${round(largestPositionPercent, 1)}% of the portfolio.`,
  });

  // Breadth.
  const breadthLevel: RiskLevel =
    holdingCount <= 3 ? "high" : holdingCount <= 9 ? "medium" : "low";
  factors.push({
    factor: "Number of holdings",
    level: breadthLevel,
    description: `${holdingCount} holding${holdingCount === 1 ? "" : "s"}.`,
  });

  // Asset-class spread, using the stored asset type rather than an inferred sector.
  const classLevel: RiskLevel =
    allocations.length <= 1 ? "high" : allocations.length === 2 ? "medium" : "low";
  factors.push({
    factor: "Asset-class spread",
    level: classLevel,
    description:
      allocations.length <= 1
        ? "Every holding is in a single asset class."
        : `Spread across ${allocations.length} asset classes.`,
  });

  factors.push({
    factor: "Overall concentration (HHI)",
    level: hhi >= 2500 ? "high" : hhi >= 1500 ? "medium" : "low",
    description: `Herfindahl-Hirschman Index of ${hhi} across positions.`,
  });

  const highs = factors.filter((f) => f.level === "high").length;
  const mediums = factors.filter((f) => f.level === "medium").length;
  const overall: RiskLevel = highs >= 2 ? "high" : highs === 1 || mediums >= 2 ? "medium" : "low";
  return { factors, overall };
}

/**
 * 0-100 from breadth and concentration. Deliberately NOT a return forecast or
 * a quality rating of the securities held — it says how spread out the
 * portfolio is, and nothing about whether it will do well.
 */
function computeHealthScore(holdingCount: number, hhi: number, classCount: number): number {
  const breadth = Math.min(40, holdingCount * 4);
  const spread = Math.max(0, 40 - Math.round((hhi / 10000) * 40));
  const classes = Math.min(20, classCount * 7);
  return Math.max(0, Math.min(100, breadth + spread + classes));
}

export function analysePortfolio(holdings: InsightHolding[]): PortfolioInsights {
  if (holdings.length === 0) {
    return {
      holdingCount: 0,
      totalValue: 0,
      totalCost: 0,
      unrealisedGain: 0,
      unrealisedGainPercent: 0,
      allocations: [],
      sectorAllocations: [],
      largestPositionPercent: 0,
      largestPositionSymbol: null,
      concentrationIndex: 0,
      riskFactors: [],
      overallRisk: "low",
      healthScore: 0,
      observations: [],
    };
  }

  const values = holdings.map((h) => ({ holding: h, value: valueOf(h) }));
  const totalValue = values.reduce((sum, v) => sum + v.value, 0);
  const totalCost = holdings.reduce((sum, h) => sum + h.quantity * h.averageCost, 0);

  // A zero-value portfolio would divide by zero below; weights are undefined
  // rather than zero, so concentration is reported as unknown (0 positions).
  const weights = totalValue > 0 ? values.map((v) => (v.value / totalValue) * 100) : [];

  const byClass = new Map<string, number>();
  for (const { holding, value } of values) {
    const key = labelAssetClass(holding.assetType);
    byClass.set(key, (byClass.get(key) ?? 0) + value);
  }
  const allocations: AllocationSlice[] = [...byClass.entries()]
    .map(([assetClass, value]) => ({
      assetClass,
      value: round(value),
      currentAllocation: totalValue > 0 ? round((value / totalValue) * 100, 1) : 0,
    }))
    .sort((a, b) => b.currentAllocation - a.currentAllocation);

  const bySector = new Map<string, number>();
  for (const { holding, value } of values) {
    const key = labelAssetClass(holding.sector);
    bySector.set(key, (bySector.get(key) ?? 0) + value);
  }
  const sectorAllocations: AllocationSlice[] = [...bySector.entries()]
    .map(([assetClass, value]) => ({
      assetClass,
      value: round(value),
      currentAllocation: totalValue > 0 ? round((value / totalValue) * 100, 1) : 0,
    }))
    .sort((a, b) => b.currentAllocation - a.currentAllocation);

  const largest = values.reduce((max, v) => (v.value > max.value ? v : max), values[0]);
  const largestPositionPercent = totalValue > 0 ? (largest.value / totalValue) * 100 : 0;
  const hhi = concentrationIndex(weights);
  const { factors, overall } = assessRisk(
    holdings.length,
    largestPositionPercent,
    hhi,
    allocations,
  );

  const unrealisedGain = totalValue - totalCost;
  const observations: string[] = [];
  if (largestPositionPercent >= 25) {
    observations.push(
      `${largest.holding.symbol} is ${round(largestPositionPercent, 1)}% of the portfolio — a loss there moves the whole balance.`,
    );
  }
  const topSector = sectorAllocations[0];
  if (
    topSector &&
    topSector.assetClass !== "Unclassified" &&
    topSector.currentAllocation >= 40
  ) {
    observations.push(
      `${topSector.currentAllocation}% of the portfolio is in ${topSector.assetClass}.`,
    );
  }
  if (allocations.length === 1) {
    observations.push(
      `Every holding is ${allocations[0].assetClass}; the portfolio has one asset class.`,
    );
  }
  if (holdings.length <= 3) {
    observations.push(
      `${holdings.length} holding${holdings.length === 1 ? "" : "s"} is a narrow base for spreading risk.`,
    );
  }

  return {
    holdingCount: holdings.length,
    totalValue: round(totalValue),
    totalCost: round(totalCost),
    unrealisedGain: round(unrealisedGain),
    unrealisedGainPercent: totalCost > 0 ? round((unrealisedGain / totalCost) * 100, 2) : 0,
    allocations,
    sectorAllocations,
    largestPositionPercent: round(largestPositionPercent, 1),
    largestPositionSymbol: largest.holding.symbol,
    concentrationIndex: hhi,
    riskFactors: factors,
    overallRisk: overall,
    healthScore: computeHealthScore(holdings.length, hhi, allocations.length),
    observations,
  };
}
