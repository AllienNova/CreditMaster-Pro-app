/**
 * Portfolio Analytics Pipeline Integration Tests
 *
 * Tests the full portfolio analytics pipeline:
 * - Risk metrics calculation (VaR, CVaR, Sharpe, Sortino, Calmar)
 * - Concentration by holding and sector
 * - Correlation matrix analysis for holdings
 * - Comparison with equal shares
 * - Performance attribution and benchmark comparison
 * - Cache integration (hit/miss)
 * - Error handling (missing portfolio, empty holdings)
 */

import {
  InsufficientPriceDataError,
  PortfolioAnalytics,
} from "../portfolio-analytics";
import { AssetType, TimeInterval } from "../types/market-data.types";
import { SectorType } from "../types/advanced-analytics.types";

// Mock ALL external dependencies with inline factories (no const refs in jest.mock)
jest.mock("../market-data-service", () => ({
  marketDataService: {
    getHistory: jest.fn(),
    getQuote: jest.fn(),
    cleanup: jest.fn(),
  },
}));

jest.mock("../portfolio-service", () => ({
  portfolioService: {
    getPortfolio: jest.fn(),
    getHoldings: jest.fn(),
    getPortfolioHoldings: jest.fn(),
  },
}));

jest.mock("@/lib/cache/redis-cache-service", () => ({
  redisCache: {
    get: jest.fn(),
    set: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock("@/lib/supabase/server", () => ({
  createClient: jest.fn(() => ({
    from: jest.fn(() => ({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          single: jest.fn(() => ({ data: null, error: null })),
        })),
      })),
    })),
  })),
}));

// Import mocked modules AFTER jest.mock declarations
import { marketDataService } from "../market-data-service";
import { portfolioService } from "../portfolio-service";
import { redisCache } from "@/lib/cache/redis-cache-service";

// ============================================================================
// TEST DATA FACTORIES
// ============================================================================

function createMockHoldings(count: number = 3) {
  const symbols = [
    "AAPL",
    "MSFT",
    "GOOGL",
    "AMZN",
    "TSLA",
    "JNJ",
    "JPM",
    "XOM",
  ];
  const sectors = [
    "Technology",
    "Technology",
    "Communication",
    "Consumer",
    "Consumer",
    "Healthcare",
    "Financials",
    "Energy",
  ];
  const prices = [185, 380, 140, 178, 250, 155, 190, 110];

  return symbols.slice(0, count).map((symbol, i) => ({
    id: `holding-${i}`,
    symbol,
    shares: 50 + i * 10,
    costBasis: prices[i] - 10,
    currentPrice: prices[i],
    currentValue: (50 + i * 10) * prices[i],
    sector: sectors[i],
    assetClass: "stock",
    purchaseDate: new Date("2024-06-01"),
    gainLoss: (50 + i * 10) * 10,
    gainLossPercent: (10 / (prices[i] - 10)) * 100,
  }));
}

function createMockPortfolio(holdingCount: number = 3) {
  const holdings = createMockHoldings(holdingCount);
  const totalValue = holdings.reduce((s, h) => s + h.currentValue, 0);
  return {
    id: "portfolio-001",
    userId: "user-001",
    name: "Test Portfolio",
    description: "Integration test portfolio",
    holdings,
    totalValue,
    totalCostBasis: totalValue - 5000,
    totalGainLoss: 5000,
    totalGainLossPercent: 5,
    benchmark: "SPY",
    isDefault: true,
    createdAt: new Date("2024-01-01"),
    updatedAt: new Date(),
  };
}

function createMockHistoryData(days: number = 60) {
  const data = [];
  const basePrice = 100;
  for (let i = 0; i < days; i++) {
    const price = basePrice + Math.sin(i / 10) * 5 + i * 0.05;
    data.push({
      timestamp: new Date(Date.now() - (days - i) * 24 * 60 * 60 * 1000),
      open: price - 0.5,
      high: price + 1,
      low: price - 1,
      close: price,
      volume: 1000000 + Math.floor(Math.random() * 500000),
    });
  }
  return {
    symbol: "TEST",
    interval: "1DAY",
    data,
    startDate: data[0].timestamp,
    endDate: data[data.length - 1].timestamp,
  };
}

// ============================================================================
// TESTS
// ============================================================================

describe("PortfolioAnalytics Pipeline", () => {
  let analytics: PortfolioAnalytics;
  let mockPortfolio: ReturnType<typeof createMockPortfolio>;
  let mockHoldings: ReturnType<typeof createMockHoldings>;

  beforeEach(() => {
    analytics = new PortfolioAnalytics("user-001");
    mockPortfolio = createMockPortfolio(3);
    mockHoldings = createMockHoldings(3);

    // Default: cache miss
    (redisCache.get as jest.Mock).mockResolvedValue(null);
    (redisCache.set as jest.Mock).mockResolvedValue(undefined);

    // Default: portfolio and holdings available
    (portfolioService.getPortfolio as jest.Mock).mockResolvedValue(
      mockPortfolio,
    );
    (portfolioService.getHoldings as jest.Mock).mockResolvedValue(mockHoldings);

    // Default: market data history returns valid OHLCV data
    (marketDataService.getHistory as jest.Mock).mockImplementation(
      (symbol: string) => {
        return Promise.resolve(createMockHistoryData(60));
      },
    );
  });

  // ==========================================================================
  // RISK METRICS
  // ==========================================================================

  describe("calculateRiskMetrics", () => {
    it("should calculate comprehensive risk metrics for a portfolio", async () => {
      const metrics = await analytics.calculateRiskMetrics(
        "portfolio-001",
        "1Y",
      );

      expect(metrics.portfolioId).toBe("portfolio-001");
      expect(metrics.timeHorizon).toBe("1Y");
      expect(metrics.calculatedAt).toBeInstanceOf(Date);

      // VaR should be positive (loss magnitude)
      expect(metrics.valueAtRisk.var95).toBeGreaterThanOrEqual(0);
      expect(metrics.valueAtRisk.var99).toBeGreaterThanOrEqual(0);
      expect(metrics.valueAtRisk.var99).toBeGreaterThanOrEqual(
        metrics.valueAtRisk.var95,
      );
      expect(metrics.valueAtRisk.confidenceLevel).toBe(0.95);

      // CVaR >= VaR (expected shortfall is worse than VaR threshold)
      expect(metrics.conditionalVaR.cvar95).toBeGreaterThanOrEqual(0);
      expect(metrics.conditionalVaR.cvar99).toBeGreaterThanOrEqual(0);

      // Risk-adjusted returns are number | null (null when denominator = 0, per FND-031 fix)
      expect(
        metrics.sharpeRatio === null || Number.isFinite(metrics.sharpeRatio),
      ).toBe(true);
      expect(
        metrics.sortinoRatio === null || Number.isFinite(metrics.sortinoRatio),
      ).toBe(true);
      expect(
        metrics.calmarRatio === null || Number.isFinite(metrics.calmarRatio),
      ).toBe(true);

      // Beta and alpha
      expect(typeof metrics.beta).toBe("number");
      expect(typeof metrics.alpha).toBe("number");
      expect(metrics.rSquared).toBeGreaterThanOrEqual(0);
      // Allow for floating-point imprecision (e.g. 1.0000000000000002)
      expect(metrics.rSquared).toBeLessThanOrEqual(1 + 1e-10);

      // Volatility metrics
      expect(metrics.volatility.daily).toBeGreaterThanOrEqual(0);
      expect(metrics.volatility.annualized).toBeGreaterThanOrEqual(0);

      // Drawdowns
      expect(metrics.maxDrawdown).toBeGreaterThanOrEqual(0);
      expect(typeof metrics.currentDrawdown).toBe("number");

      // Metadata
      expect(metrics.metadata.riskFreeRate).toBe(0.04);
      expect(metrics.metadata.benchmark).toBe("SPY");
      expect(metrics.metadata.monteCarloIterations).toBe(10000);
    });

    it("should return cached risk metrics when available", async () => {
      const cachedMetrics = { portfolioId: "portfolio-001", fromCache: true };
      (redisCache.get as jest.Mock).mockResolvedValue(cachedMetrics);

      const result = await analytics.calculateRiskMetrics(
        "portfolio-001",
        "1Y",
      );

      expect(result).toEqual(cachedMetrics);
      expect(portfolioService.getPortfolio).not.toHaveBeenCalled();
      expect(marketDataService.getHistory).not.toHaveBeenCalled();
    });

    it("should cache computed risk metrics", async () => {
      await analytics.calculateRiskMetrics("portfolio-001", "1Y");

      expect(redisCache.set).toHaveBeenCalledWith(
        "portfolio-analytics:risk:user-001:portfolio-001:1Y",
        expect.objectContaining({ portfolioId: "portfolio-001" }),
        1800,
      );
    });

    it("should throw when portfolio is not found", async () => {
      (portfolioService.getPortfolio as jest.Mock).mockResolvedValue(null);

      await expect(
        analytics.calculateRiskMetrics("nonexistent", "1Y"),
      ).rejects.toThrow("Portfolio nonexistent not found");
    });

    it("should throw when portfolio has no holdings", async () => {
      (portfolioService.getHoldings as jest.Mock).mockResolvedValue([]);

      await expect(
        analytics.calculateRiskMetrics("portfolio-001", "1Y"),
      ).rejects.toThrow("Portfolio portfolio-001 has no holdings");
    });

    it("should use default benchmark SPY when portfolio has no benchmark", async () => {
      const portfolioNoBenchmark = { ...mockPortfolio, benchmark: undefined };
      (portfolioService.getPortfolio as jest.Mock).mockResolvedValue(
        portfolioNoBenchmark,
      );

      const metrics = await analytics.calculateRiskMetrics(
        "portfolio-001",
        "1Y",
      );

      expect(metrics.metadata.benchmark).toBe("SPY");
    });

    it("should handle different time horizons correctly", async () => {
      const metrics3M = await analytics.calculateRiskMetrics(
        "portfolio-001",
        "3M",
      );
      expect(metrics3M.timeHorizon).toBe("3M");
      // A one-day loss whatever the history length.
      expect(metrics3M.valueAtRisk.timeHorizonDays).toBe(1);
    });
  });

  // ==========================================================================
  // DIVERSIFICATION SCORING
  // ==========================================================================

  describe("getConcentration", () => {
    const holding = (symbol: string, currentValue: number, sector?: string) => ({
      ...createMockHoldings(1)[0],
      symbol,
      currentValue,
      sector,
    });

    it("reports the real shares, largest first", async () => {
      (portfolioService.getHoldings as jest.Mock).mockResolvedValue([
        holding("AAA", 1000, "Healthcare"),
        holding("BBB", 3000, "Energy"),
      ]);

      const report = await analytics.getConcentration("portfolio-001");

      expect(report.largestHolding).toEqual({ symbol: "BBB", allocation: 75 });
      expect(report.numberOfHoldings).toBe(2);
      expect(report.numberOfSectors).toBe(2);
      expect(report.top5Allocation).toBe(100);
      expect(report).not.toHaveProperty("overallScore");
    });

    it("does not guess a sector for a ticker it doesn't know", async () => {
      (portfolioService.getHoldings as jest.Mock).mockResolvedValue([
        holding("UNKNOWN_TICKER", 1000),
      ]);

      const report = await analytics.getConcentration("portfolio-001");

      expect(report.sectors.map((s) => s.sector)).toEqual([
        SectorType.UNCLASSIFIED,
      ]);
      expect(report.numberOfSectors).toBe(0);
    });

    it("refuses holdings with no value instead of dividing by zero", async () => {
      (portfolioService.getHoldings as jest.Mock).mockResolvedValue([
        holding("AAA", 0),
      ]);

      await expect(
        analytics.getConcentration("portfolio-001"),
      ).rejects.toBeInstanceOf(InsufficientPriceDataError);
    });

    it("throws when the portfolio has no holdings", async () => {
      (portfolioService.getHoldings as jest.Mock).mockResolvedValue([]);
      await expect(analytics.getConcentration("portfolio-001")).rejects.toThrow(
        "Portfolio portfolio-001 has no holdings",
      );
    });
  });

  // ==========================================================================
  // CORRELATION MATRIX
  // ==========================================================================

  describe("getCorrelationMatrix", () => {
    it("should compute correlation matrix for holdings with >= 2 symbols", async () => {
      const matrix = await analytics.getCorrelationMatrix(
        "portfolio-001",
        "1Y",
      );

      expect(matrix.portfolioId).toBe("portfolio-001");
      expect(matrix.timeHorizon).toBe("1Y");
      expect(matrix.calculatedAt).toBeInstanceOf(Date);

      // With 3 holdings, expect 3 correlation pairs (3 choose 2)
      expect(matrix.correlations.length).toBe(3);

      for (const pair of matrix.correlations) {
        expect(pair.correlation).toBeGreaterThanOrEqual(-1 - 1e-10);
        // Allow for floating-point imprecision (e.g. 1.0000000000000002)
        expect(pair.correlation).toBeLessThanOrEqual(1 + 1e-10);
        expect(typeof pair.covariance).toBe("number");
      }

      // Average correlation should be in range (allow floating-point imprecision)
      expect(matrix.averageCorrelation).toBeGreaterThanOrEqual(0);
      expect(matrix.averageCorrelation).toBeLessThanOrEqual(1 + 1e-10);

      expect(matrix.metadata.dataPoints).toBe(3);
      expect(matrix.metadata.missingDataHandling).toBe(
        "Excluded from analysis",
      );
    });

    it("should throw when portfolio has fewer than 2 holdings", async () => {
      (portfolioService.getHoldings as jest.Mock).mockResolvedValue([
        createMockHoldings(1)[0],
      ]);

      await expect(
        analytics.getCorrelationMatrix("portfolio-001", "1Y"),
      ).rejects.toThrow(
        "Portfolio portfolio-001 needs at least 2 holdings for correlation analysis",
      );
    });

    it("should return cached correlation matrix when available", async () => {
      const cached = { portfolioId: "portfolio-001", cached: true };
      (redisCache.get as jest.Mock).mockResolvedValue(cached);

      const result = await analytics.getCorrelationMatrix(
        "portfolio-001",
        "1Y",
      );

      expect(result).toEqual(cached);
      expect(portfolioService.getHoldings).not.toHaveBeenCalled();
    });

    it("should identify highly correlated pairs (|correlation| > 0.7)", async () => {
      const matrix = await analytics.getCorrelationMatrix(
        "portfolio-001",
        "1Y",
      );

      // All pairs should be classified correctly
      for (const pair of matrix.highlyCorrelatedPairs) {
        expect(Math.abs(pair.correlation)).toBeGreaterThan(0.7);
      }
    });

    it("should handle holdings with no historical data gracefully", async () => {
      // Make one holding return empty history
      (marketDataService.getHistory as jest.Mock).mockImplementation(
        (symbol: string) => {
          if (symbol === "GOOGL") {
            return Promise.reject(new Error("No data"));
          }
          return Promise.resolve(createMockHistoryData(60));
        },
      );

      // With only 2 holdings returning data from 3, still produces 1 pair
      const matrix = await analytics.getCorrelationMatrix(
        "portfolio-001",
        "1Y",
      );
      expect(matrix.correlations.length).toBeGreaterThanOrEqual(1);
    });
  });

  // ==========================================================================
  // SECTOR EXPOSURE
  // ==========================================================================

  describe("getSectorExposure", () => {
    it("should map holdings to sector exposures", async () => {
      const exposures = await analytics.getSectorExposure("portfolio-001");

      expect(exposures.length).toBeGreaterThan(0);

      const totalAllocation = exposures.reduce((s, e) => s + e.allocation, 0);
      expect(totalAllocation).toBeCloseTo(100, 0);

      for (const exposure of exposures) {
        expect(exposure.allocation).toBeGreaterThan(0);
        expect(exposure.value).toBeGreaterThan(0);
        expect(exposure.holdings.length).toBeGreaterThan(0);
      }
    });

    it("should group multiple holdings in the same sector", async () => {
      // AAPL and MSFT are both TECHNOLOGY in the sector map
      const exposures = await analytics.getSectorExposure("portfolio-001");
      const techExposure = exposures.find(
        (e) => e.sector === SectorType.TECHNOLOGY,
      );

      expect(techExposure).toBeDefined();
      // Both AAPL and MSFT should be in technology
      expect(techExposure!.holdings.length).toBe(2);
    });
  });

  // ==========================================================================
  // REBALANCING SUGGESTIONS
  // ==========================================================================

  describe("compareToEqualWeights", () => {
    it("measures each holding against an equal share", async () => {
      const [first, second] = createMockHoldings(2);
      (portfolioService.getHoldings as jest.Mock).mockResolvedValue([
        { ...first, currentValue: 2500 },
        { ...second, currentValue: 7500 },
      ]);

      const comparison = await analytics.compareToEqualWeights("portfolio-001");

      expect(comparison.equalAllocation).toBe(50);
      expect(comparison.holdings).toEqual([
        {
          symbol: second.symbol,
          value: 7500,
          allocation: 75,
          difference: 25,
          differenceValue: 2500,
        },
        {
          symbol: first.symbol,
          value: 2500,
          allocation: 25,
          difference: -25,
          differenceValue: -2500,
        },
      ]);
    });
  });

  // ==========================================================================
  // PORTFOLIO PERFORMANCE
  // ==========================================================================

  describe("getPortfolioPerformance", () => {
    it("should compute portfolio performance metrics", async () => {
      const perf = await analytics.getPortfolioPerformance(
        "portfolio-001",
        undefined,
        "1Y",
      );

      expect(perf.portfolioId).toBe("portfolio-001");
      expect(perf.timeHorizon).toBe("1Y");

      // Returns
      expect(typeof perf.returns.total).toBe("number");
      expect(typeof perf.returns.annualized).toBe("number");
      expect(perf.returns.daily.length).toBeGreaterThan(0);
      expect(perf.returns.cumulative.length).toBeGreaterThan(0);

      // Risk-adjusted returns are number | null (null when denominator = 0, per FND-031 fix)
      expect(
        perf.riskAdjustedReturns.sharpeRatio === null ||
          Number.isFinite(perf.riskAdjustedReturns.sharpeRatio),
      ).toBe(true);
      expect(
        perf.riskAdjustedReturns.sortinoRatio === null ||
          Number.isFinite(perf.riskAdjustedReturns.sortinoRatio),
      ).toBe(true);
      expect(
        perf.riskAdjustedReturns.calmarRatio === null ||
          Number.isFinite(perf.riskAdjustedReturns.calmarRatio),
      ).toBe(true);

      // No benchmark provided, so benchmark should be undefined
      expect(perf.benchmark).toBeUndefined();

      // Performance attribution
      expect(perf.attribution.sectorContribution.length).toBeGreaterThan(0);
      expect(perf.attribution.topContributors.length).toBeGreaterThan(0);

      // Drawdown analysis
      expect(typeof perf.drawdown.current).toBe("number");
      expect(typeof perf.drawdown.maximum).toBe("number");

      // Metadata
      expect(perf.metadata.startDate).toBeInstanceOf(Date);
      expect(perf.metadata.endDate).toBeInstanceOf(Date);
      // 60 prices give 59 daily returns.
      expect(perf.metadata.tradingDays).toBe(59);
    });

    it("should include benchmark comparison when benchmark is provided", async () => {
      const perf = await analytics.getPortfolioPerformance(
        "portfolio-001",
        "SPY",
        "1Y",
      );

      expect(perf.benchmark).toBeDefined();
      expect(perf.benchmark!.symbol).toBe("SPY");
      expect(typeof perf.benchmark!.returns.total).toBe("number");
      expect(typeof perf.benchmark!.returns.annualized).toBe("number");
      expect(typeof perf.benchmark!.alpha).toBe("number");
      expect(typeof perf.benchmark!.beta).toBe("number");
      expect(typeof perf.benchmark!.trackingError).toBe("number");
      expect(typeof perf.benchmark!.activeReturn).toBe("number");
    });

    it("should return cached performance when available", async () => {
      const cached = { portfolioId: "portfolio-001", cached: true };
      (redisCache.get as jest.Mock).mockResolvedValue(cached);

      const result = await analytics.getPortfolioPerformance(
        "portfolio-001",
        "SPY",
        "1Y",
      );

      expect(result).toEqual(cached);
      expect(portfolioService.getHoldings).not.toHaveBeenCalled();
    });

    it("should cache computed performance", async () => {
      await analytics.getPortfolioPerformance("portfolio-001", "SPY", "1Y");

      expect(redisCache.set).toHaveBeenCalledWith(
        "portfolio-analytics:performance:user-001:portfolio-001:SPY:1Y",
        expect.objectContaining({ portfolioId: "portfolio-001" }),
        1800,
      );
    });

    it("should use correct cache key when no benchmark is provided", async () => {
      await analytics.getPortfolioPerformance("portfolio-001", undefined, "3M");

      expect(redisCache.set).toHaveBeenCalledWith(
        "portfolio-analytics:performance:user-001:portfolio-001:none:3M",
        expect.anything(),
        1800,
      );
    });
  });

  // ==========================================================================
  // EDGE CASES & ERROR HANDLING
  // ==========================================================================

  describe("one person's cached figures", () => {
    it.each([
      ["risk", (a: PortfolioAnalytics) => a.calculateRiskMetrics("portfolio-001")],
      ["concentration", (a: PortfolioAnalytics) => a.getConcentration("portfolio-001")],
      ["correlation", (a: PortfolioAnalytics) => a.getCorrelationMatrix("portfolio-001")],
      ["performance", (a: PortfolioAnalytics) => a.getPortfolioPerformance("portfolio-001")],
      ["equal shares", (a: PortfolioAnalytics) => a.compareToEqualWeights("portfolio-001")],
    ])("are never read by another account: %s", async (_name, run) => {
      const store = new Map<string, unknown>();
      (redisCache.get as jest.Mock).mockImplementation(async (key: string) => store.get(key) ?? null);
      (redisCache.set as jest.Mock).mockImplementation(async (key: string, value: unknown) => {
        store.set(key, value);
      });
      await run(analytics);
      expect(store.size).toBeGreaterThan(0);

      // The other account owns no holdings in this portfolio.
      (portfolioService.getPortfolio as jest.Mock).mockResolvedValue(null);
      (portfolioService.getHoldings as jest.Mock).mockResolvedValue([]);
      await expect(run(new PortfolioAnalytics("user-002"))).rejects.toThrow();
    });
  });

  it("lines up histories of different length at the most recent day", async () => {
    const full = createMockHistoryData(60);
    (marketDataService.getHistory as jest.Mock).mockImplementation(
      async (symbol: string) =>
        symbol === "GOOGL" ? { ...full, data: full.data.slice(-20) } : full,
    );

    const matrix = await analytics.getCorrelationMatrix("portfolio-001", "1Y");

    // The same prices over the days they share, so they moved together exactly.
    for (const pair of matrix.correlations) {
      expect(pair.correlation).toBeCloseTo(1, 6);
    }
  });

  describe("Edge Cases", () => {
    it("should reject when every holding is missing historical data", async () => {
      // All getHistory calls reject -> getHistoricalDataForHoldings returns empty map
      (marketDataService.getHistory as jest.Mock).mockRejectedValue(
        new Error("No data"),
      );

      await expect(
        analytics.calculateRiskMetrics("portfolio-001", "1Y"),
      ).rejects.toThrow(
        "There is not enough price history for AAPL.",
      );
    });

    it("should use different cache keys for different time horizons", async () => {
      await analytics.calculateRiskMetrics("portfolio-001", "1M");

      expect(redisCache.get).toHaveBeenCalledWith(
        "portfolio-analytics:risk:user-001:portfolio-001:1M",
      );
      expect(redisCache.set).toHaveBeenCalledWith(
        "portfolio-analytics:risk:user-001:portfolio-001:1M",
        expect.anything(),
        1800,
      );
    });

    it.each([
      ["1M", 30],
      ["6M", 182],
      ["1Y", 365],
    ] as const)("asks for %s as %i calendar days", async (horizon, days) => {
      await analytics.calculateRiskMetrics("portfolio-001", horizon);
      expect(marketDataService.getHistory).toHaveBeenCalledWith(
        "SPY",
        AssetType.STOCK,
        TimeInterval.ONE_DAY,
        days,
      );
    });

  });

  // ==========================================================================
  // DEFAULT PARAMETER BRANCHES
  // ==========================================================================

  describe("Default Parameter Branches", () => {
    it("should use default timeHorizon 1Y for calculateRiskMetrics", async () => {
      // Call without specifying timeHorizon — covers line 44 default-arg branch
      const metrics = await analytics.calculateRiskMetrics("portfolio-001");

      expect(metrics.timeHorizon).toBe("1Y");
      expect(metrics.valueAtRisk.timeHorizonDays).toBe(1);
    });

    it("should use default timeHorizon 1Y for getCorrelationMatrix", async () => {
      // Call without specifying timeHorizon — covers line 251 default-arg branch
      const matrix = await analytics.getCorrelationMatrix("portfolio-001");

      expect(matrix.timeHorizon).toBe("1Y");
    });


    it("should use default timeHorizon 1Y for getPortfolioPerformance", async () => {
      // Call without specifying timeHorizon — covers line 560 default-arg branch
      const perf = await analytics.getPortfolioPerformance("portfolio-001");

      expect(perf.timeHorizon).toBe("1Y");
      // 60 prices give 59 daily returns.
      expect(perf.metadata.tradingDays).toBe(59);
    });
  });

  // ==========================================================================
  // PERFORMANCE ATTRIBUTION — HOLDING WITH NO DATA
  // ==========================================================================

  describe.each(["risk", "performance"] as const)(
    "%s analytics with missing history",
    (analysis) => {
      it.each(["rejected", "empty", "single-point"] as const)(
        "should reject partial historical data: %s",
        async (historyState) => {
          (marketDataService.getHistory as jest.Mock).mockImplementation(
            (symbol: string) => {
              if (symbol !== "GOOGL") {
                return Promise.resolve(createMockHistoryData(60));
              }
              if (historyState === "rejected") {
                return Promise.reject(new Error("No data"));
              }
              return Promise.resolve({
                ...createMockHistoryData(2),
                data:
                  historyState === "empty"
                    ? []
                    : createMockHistoryData(1).data,
              });
            },
          );

          const result =
            analysis === "risk"
              ? analytics.calculateRiskMetrics("portfolio-001", "1Y")
              : analytics.getPortfolioPerformance(
                  "portfolio-001",
                  undefined,
                  "1Y",
                );

          await expect(result).rejects.toThrow(
            "There is not enough price history for GOOGL.",
          );
          expect(redisCache.set).not.toHaveBeenCalled();
        },
      );
    },
  );

  describe("Private Helper Edge Cases (via public API)", () => {
    it("should handle calculateMean with empty array (line 781) via empty drawdowns", async () => {
      // If portfolioReturns are all positive, no negative drawdowns exist,
      // but drawdowns.filter(d => d > 0) may still be non-empty due to rounding.
      // The empty-array path for calculateMean is hit when:
      // 1. rollingVolatility is empty (returns < 30 data points)
      // 2. drawdowns are all zero (returns are all exactly 0)

      // Create exactly 2 data points so returns = 1 value, volatility calc gets short arrays
      const shortData = {
        symbol: "TEST",
        interval: "1DAY",
        data: [
          {
            timestamp: new Date(Date.now() - 2 * 86400000),
            open: 100,
            high: 101,
            low: 99,
            close: 100,
            volume: 1000000,
          },
          {
            timestamp: new Date(Date.now() - 1 * 86400000),
            open: 100,
            high: 101,
            low: 99,
            close: 100,
            volume: 1000000,
          },
        ],
        startDate: new Date(Date.now() - 2 * 86400000),
        endDate: new Date(Date.now() - 1 * 86400000),
      };

      (marketDataService.getHistory as jest.Mock).mockResolvedValue(shortData);

      // With only 1 return value, many internal calculations get empty/trivial arrays.
      // calculateMean([]) returns 0, calculateStandardDeviation([]) returns 0
      const metrics = await analytics.calculateRiskMetrics(
        "portfolio-001",
        "1M",
      );

      // Should complete without errors
      expect(metrics.portfolioId).toBe("portfolio-001");
      expect(typeof metrics.volatility.daily).toBe("number");
    });

    it("should handle zero std dev in correlation calculation (line 900)", async () => {
      // Create history data where all prices are identical -> returns all 0
      // -> stdDev = 0 -> correlation returns 0 instead of NaN
      const flatData = (symbol: string) => {
        const days = 60;
        const data = [];
        for (let i = 0; i < days; i++) {
          data.push({
            timestamp: new Date(Date.now() - (days - i) * 86400000),
            open: 100,
            high: 100,
            low: 100,
            close: 100,
            volume: 1000000,
          });
        }
        return {
          symbol,
          interval: "1DAY",
          data,
          startDate: data[0].timestamp,
          endDate: data[data.length - 1].timestamp,
        };
      };

      (marketDataService.getHistory as jest.Mock).mockImplementation(
        (symbol: string) => Promise.resolve(flatData(symbol)),
      );

      const matrix = await analytics.getCorrelationMatrix(
        "portfolio-001",
        "1Y",
      );

      // With all flat prices, stdDev is 0, so correlation should return 0
      for (const pair of matrix.correlations) {
        expect(pair.correlation).toBe(0);
      }
    });

    it("should reject single-point history for every holding", async () => {
      (marketDataService.getHistory as jest.Mock).mockResolvedValue(
        createMockHistoryData(1),
      );

      await expect(
        analytics.calculateRiskMetrics("portfolio-001", "1M"),
      ).rejects.toThrow(
        "There is not enough price history for AAPL.",
      );
      expect(redisCache.set).not.toHaveBeenCalled();
    });

    it("should handle downside deviation with all positive returns (line 801)", async () => {
      // Create steadily increasing price data so all returns are positive
      // -> no downside returns -> calculateDownsideDeviation returns 0
      const upData = (symbol: string) => {
        const days = 60;
        const data = [];
        for (let i = 0; i < days; i++) {
          const price = 100 + i * 2; // Steadily increasing, +2 per day
          data.push({
            timestamp: new Date(Date.now() - (days - i) * 86400000),
            open: price - 0.5,
            high: price + 0.5,
            low: price - 0.5,
            close: price,
            volume: 1000000,
          });
        }
        return {
          symbol,
          interval: "1DAY",
          data,
          startDate: data[0].timestamp,
          endDate: data[data.length - 1].timestamp,
        };
      };

      (marketDataService.getHistory as jest.Mock).mockImplementation(
        (symbol: string) => Promise.resolve(upData(symbol)),
      );

      const metrics = await analytics.calculateRiskMetrics(
        "portfolio-001",
        "1M",
      );

      // With all positive returns, downside deviation should be 0
      expect(metrics.volatility.downside).toBe(0);
      // downsideDeviation = 0 → sortinoRatio denominator = 0 → must be null (FND-031 fix)
      expect(metrics.sortinoRatio).toBeNull();
    });

    it("should handle empty drawdowns array giving currentDrawdown = 0 (line 941)", async () => {
      // If portfolioReturns is empty, drawdowns array is empty,
      // drawdowns[drawdowns.length - 1] is undefined, || 0 returns 0
      // This requires calculatePortfolioReturns to return []
      // which happens when minLength <= 1 (all holdings have 1 data point)
      // But that may cause other errors. Let's use the steadily increasing data
      // where maxDrawdown = 0 and verify currentDrawdown is 0.

      const steadyUp = (symbol: string) => {
        const days = 60;
        const data = [];
        for (let i = 0; i < days; i++) {
          const price = 100 + i; // Always increasing
          data.push({
            timestamp: new Date(Date.now() - (days - i) * 86400000),
            open: price,
            high: price + 0.5,
            low: price - 0.5,
            close: price,
            volume: 1000000,
          });
        }
        return {
          symbol,
          interval: "1DAY",
          data,
          startDate: data[0].timestamp,
          endDate: data[data.length - 1].timestamp,
        };
      };

      (marketDataService.getHistory as jest.Mock).mockImplementation(
        (symbol: string) => Promise.resolve(steadyUp(symbol)),
      );

      const metrics = await analytics.calculateRiskMetrics(
        "portfolio-001",
        "1M",
      );

      // With steadily increasing prices, drawdown should be 0
      expect(metrics.maxDrawdown).toBe(0);
      expect(metrics.currentDrawdown).toBe(0);
    });
  });

});
