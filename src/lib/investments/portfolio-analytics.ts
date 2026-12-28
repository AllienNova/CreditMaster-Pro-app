/**
 * Portfolio Analytics Service
 *
 * Every figure is worked out from the caller's holdings and price history:
 * - Risk metrics (VaR, CVaR, Sharpe, Sortino, Calmar ratios)
 * - How concentrated the portfolio is, by holding and by sector
 * - Correlation matrix analysis
 * - Current weights against an equal split
 * - Performance attribution
 */

import {
  RiskMetrics,
  ConcentrationReport,
  CorrelationMatrix,
  EqualWeightComparison,
  PortfolioPerformance,
  TimeHorizon,
  SectorType,
  SectorTypeSchema,
  SectorExposure,
} from "./types/advanced-analytics.types";
import { AssetType, TimeInterval } from "./types/market-data.types";
import { marketDataService } from "./market-data-service";
import { portfolioService, type PortfolioHolding } from "./portfolio-service";
import { redisCache } from "@/lib/cache/redis-cache-service";
import {
  InsufficientHoldingsError,
  InsufficientPriceDataError,
} from "./portfolio-analytics-errors";

export { InsufficientHoldingsError, InsufficientPriceDataError };

const TRADING_DAYS_PER_YEAR = 252;
const TOP_FIVE = 5;
const TOP_TEN = 10;

type PricePoint = { date: Date; close: number };

export class PortfolioAnalytics {
  private readonly CACHE_TTL = 1800; // 30 minutes

  constructor(private readonly userId: string) {}

  /**
   * The user id is part of every key. A cached report is returned before the
   * holdings are read, so a key without it would hand one person's figures to
   * anyone who asked for that portfolio id.
   */
  private cacheKey(report: string, ...parts: string[]): string {
    return ["portfolio-analytics", report, this.userId, ...parts].join(":");
  }

  /** The caller's holdings, refused when there is nothing to divide by. */
  private async getValuedHoldings(
    portfolioId: string,
  ): Promise<{ holdings: PortfolioHolding[]; totalValue: number }> {
    const holdings = await portfolioService.getHoldings(
      portfolioId,
      this.userId,
    );
    if (holdings.length === 0) {
      throw new Error(`Portfolio ${portfolioId} has no holdings`);
    }
    const totalValue = holdings.reduce((sum, h) => sum + h.currentValue, 0);
    if (!(totalValue > 0)) {
      throw new InsufficientPriceDataError(
        "These holdings have no current value yet.",
      );
    }
    return { holdings, totalValue };
  }

  /**
   * Calculate comprehensive risk metrics using Modern Portfolio Theory
   */
  async calculateRiskMetrics(
    portfolioId: string,
    timeHorizon: TimeHorizon = "1Y",
  ): Promise<RiskMetrics> {
    // Check cache first
    const cacheKey = this.cacheKey("risk", portfolioId, timeHorizon);
    const cached = await redisCache.get<RiskMetrics>(cacheKey);
    if (cached) return cached;

    // Get portfolio holdings
    const portfolio = await portfolioService.getPortfolio(portfolioId, this.userId);
    if (!portfolio) {
      throw new Error(`Portfolio ${portfolioId} not found`);
    }

    const { holdings, totalValue } = await this.getValuedHoldings(portfolioId);

    const days = this.timeHorizonToDays(timeHorizon);
    const historicalData = await this.getHistoricalDataForHoldings(
      holdings,
      days,
    );

    // Calculate portfolio returns
    const portfolioReturns = this.calculatePortfolioReturns(
      holdings,
      historicalData,
    );

    // Get benchmark data if available
    const benchmark = portfolio.benchmark || "SPY";
    const benchmarkHistory = await marketDataService.getHistory(
      benchmark,
      AssetType.STOCK,
      TimeInterval.ONE_DAY,
      days,
    );
    const benchmarkReturns = this.calculateReturns(
      benchmarkHistory.data.map((d) => d.close),
    );

    // Calculate volatility metrics
    const dailyVolatility = this.calculateStandardDeviation(portfolioReturns);
    const annualizedVolatility =
      dailyVolatility * Math.sqrt(TRADING_DAYS_PER_YEAR);

    // An assumption, returned in metadata so the screens can say so.
    const riskFreeRate = 0.04; // 4% annual
    const dailyRiskFreeRate = riskFreeRate / TRADING_DAYS_PER_YEAR;

    // Calculate downside deviation for Sortino ratio
    const downsideDeviation = this.calculateDownsideDeviation(
      portfolioReturns,
      dailyRiskFreeRate,
    );

    // Calculate VaR and CVaR using Monte Carlo simulation
    const { var95, var99, cvar95, cvar99 } = await this.calculateVaRCVaR(
      portfolioReturns,
      totalValue,
      10000, // Monte Carlo iterations
    );

    // Calculate returns
    const totalReturn =
      portfolioReturns.reduce((acc, r) => acc * (1 + r), 1) - 1;
    const annualizedReturn = this.annualize(
      1 + totalReturn,
      portfolioReturns.length,
    );

    // Calculate risk-adjusted return metrics — null when denominator is 0 (mathematically undefined)
    const sharpeRatio =
      annualizedVolatility === 0 || !Number.isFinite(annualizedVolatility)
        ? null
        : (annualizedReturn - riskFreeRate) / annualizedVolatility;
    const sortinoRatioDenom = downsideDeviation * Math.sqrt(252);
    const sortinoRatio =
      sortinoRatioDenom === 0 || !Number.isFinite(sortinoRatioDenom)
        ? null
        : (annualizedReturn - riskFreeRate) / sortinoRatioDenom;

    // Calculate drawdowns
    const { maxDrawdown, currentDrawdown, averageDrawdown } =
      this.calculateDrawdowns(portfolioReturns);
    const absMaxDrawdown = Math.abs(maxDrawdown);
    const calmarRatio =
      absMaxDrawdown === 0 || !Number.isFinite(absMaxDrawdown)
        ? null
        : annualizedReturn / absMaxDrawdown;

    // Calculate beta and alpha vs benchmark
    const { beta, alpha, rSquared } = this.calculateBetaAlpha(
      portfolioReturns,
      benchmarkReturns,
      riskFreeRate,
    );

    // Calculate tracking error and information ratio
    const trackingError = this.calculateTrackingError(
      portfolioReturns,
      benchmarkReturns,
    );
    const informationRatio =
      alpha === null ||
      trackingError === 0 ||
      !Number.isFinite(trackingError)
        ? null
        : alpha / trackingError;

    const riskMetrics: RiskMetrics = {
      portfolioId,
      timeHorizon,
      calculatedAt: new Date(),
      valueAtRisk: {
        var95,
        var99,
        confidenceLevel: 0.95,
        // The simulation draws one day's return, whatever the history length.
        timeHorizonDays: 1,
      },
      conditionalVaR: {
        cvar95,
        cvar99,
        expectedShortfall: cvar95,
      },
      sharpeRatio,
      sortinoRatio,
      calmarRatio,
      beta,
      alpha,
      rSquared,
      volatility: {
        daily: dailyVolatility,
        annualized: annualizedVolatility,
        downside: downsideDeviation,
      },
      maxDrawdown,
      currentDrawdown,
      averageDrawdown,
      trackingError,
      informationRatio,
      metadata: {
        riskFreeRate,
        benchmark,
        monteCarloIterations: 10000,
        observedDays: portfolioReturns.length,
      },
    };

    await redisCache.set(cacheKey, riskMetrics, this.CACHE_TTL);
    return riskMetrics;
  }

  /**
   * How concentrated the portfolio is. Facts only: this used to return scores
   * out of 100 in which geography was always 65 and asset class always 50.
   */
  async getConcentration(portfolioId: string): Promise<ConcentrationReport> {
    const cacheKey = this.cacheKey("concentration", portfolioId);
    const cached = await redisCache.get<ConcentrationReport>(cacheKey);
    if (cached) return cached;

    const { holdings, totalValue } = await this.getValuedHoldings(portfolioId);
    const share = (value: number) => (value / totalValue) * 100;
    const ranked = [...holdings].sort(
      (a, b) => b.currentValue - a.currentValue,
    );
    const shareOfTop = (count: number) =>
      share(ranked.slice(0, count).reduce((sum, h) => sum + h.currentValue, 0));

    const sectors = this.groupBySector(holdings, totalValue);
    const known = sectors.filter((s) => s.sector !== SectorType.UNCLASSIFIED);

    const report: ConcentrationReport = {
      portfolioId,
      calculatedAt: new Date(),
      numberOfHoldings: holdings.length,
      largestHolding: {
        symbol: ranked[0].symbol,
        allocation: share(ranked[0].currentValue),
      },
      top5Allocation: shareOfTop(TOP_FIVE),
      top10Allocation: shareOfTop(TOP_TEN),
      numberOfSectors: known.length,
      sectors,
    };

    await redisCache.set(cacheKey, report, this.CACHE_TTL);
    return report;
  }

  /**
   * Calculate correlation matrix for all holdings
   */
  async getCorrelationMatrix(
    portfolioId: string,
    timeHorizon: TimeHorizon = "1Y",
  ): Promise<CorrelationMatrix> {
    const cacheKey = this.cacheKey("correlation", portfolioId, timeHorizon);
    const cached = await redisCache.get<CorrelationMatrix>(cacheKey);
    if (cached) return cached;

    const holdings = await portfolioService.getHoldings(portfolioId, this.userId);
    if (holdings.length < 2) {
      throw new InsufficientHoldingsError(
        portfolioId,
        2,
        holdings.length,
        "correlation analysis",
      );
    }

    const days = this.timeHorizonToDays(timeHorizon);
    const historicalData = await this.getHistoricalDataForHoldings(
      holdings,
      days,
    );

    // Calculate returns for each holding
    const returnsMap = new Map<string, number[]>();
    for (const holding of holdings) {
      const data = historicalData.get(holding.symbol);
      if (data && data.length > 1) {
        const returns = this.calculateReturns(data.map((d) => d.close));
        returnsMap.set(holding.symbol, returns);
      }
    }

    // Calculate correlation for all pairs
    const symbols = Array.from(returnsMap.keys());
    const correlations: Array<{
      symbol1: string;
      symbol2: string;
      correlation: number;
      covariance: number;
    }> = [];

    for (let i = 0; i < symbols.length; i++) {
      for (let j = i + 1; j < symbols.length; j++) {
        const symbol1 = symbols[i];
        const symbol2 = symbols[j];
        const [returns1, returns2] = this.alignToLatest(
          returnsMap.get(symbol1) ?? [],
          returnsMap.get(symbol2) ?? [],
        );

        const correlation = this.calculateCorrelation(returns1, returns2);
        const covariance = this.calculateCovariance(returns1, returns2);

        correlations.push({ symbol1, symbol2, correlation, covariance });
      }
    }

    // Find highly correlated pairs (|correlation| > 0.7)
    const highlyCorrelatedPairs = correlations
      .filter((c) => Math.abs(c.correlation) > 0.7)
      .map((c) => ({
        symbol1: c.symbol1,
        symbol2: c.symbol2,
        correlation: c.correlation,
      }));

    if (correlations.length === 0) {
      throw new InsufficientPriceDataError(
        "There is not enough price history to compare these holdings.",
      );
    }

    // Average strength: the sign is dropped, so opposites do not cancel out
    const avgCorrelation =
      correlations.reduce((sum, c) => sum + Math.abs(c.correlation), 0) /
      correlations.length;
    const maxCorrelation = Math.max(...correlations.map((c) => c.correlation));
    const minCorrelation = Math.min(...correlations.map((c) => c.correlation));

    const correlationMatrix: CorrelationMatrix = {
      portfolioId,
      timeHorizon,
      calculatedAt: new Date(),
      correlations,
      highlyCorrelatedPairs,
      averageCorrelation: avgCorrelation,
      maxCorrelation,
      minCorrelation,
      metadata: {
        dataPoints: correlations.length,
        missingDataHandling: "Excluded from analysis",
      },
    };

    await redisCache.set(cacheKey, correlationMatrix, this.CACHE_TTL);
    return correlationMatrix;
  }

  /** Get sector exposure, largest first. */
  async getSectorExposure(portfolioId: string): Promise<SectorExposure[]> {
    const { holdings, totalValue } = await this.getValuedHoldings(portfolioId);
    return this.groupBySector(holdings, totalValue);
  }

  private groupBySector(
    holdings: PortfolioHolding[],
    totalValue: number,
  ): SectorExposure[] {
    const groups = new Map<SectorType, PortfolioHolding[]>();
    for (const holding of holdings) {
      const sector = this.getSector(holding);
      groups.set(sector, [...(groups.get(sector) ?? []), holding]);
    }

    return Array.from(groups, ([sector, members]) => {
      const value = members.reduce((sum, h) => sum + h.currentValue, 0);
      return {
        sector,
        allocation: (value / totalValue) * 100,
        value,
        holdings: members.map((h) => ({
          symbol: h.symbol,
          allocation: (h.currentValue / totalValue) * 100,
        })),
      };
    }).sort((a, b) => b.value - a.value);
  }

  /**
   * Each holding's share against an equal split. A comparison, not advice: it
   * used to be presented as Modern Portfolio Theory with buy and sell orders,
   * a fixed 15% "expected improvement", and the size of the trades as a cost.
   */
  async compareToEqualWeights(
    portfolioId: string,
  ): Promise<EqualWeightComparison> {
    const cacheKey = this.cacheKey("equal-weights", portfolioId);
    const cached = await redisCache.get<EqualWeightComparison>(cacheKey);
    if (cached) return cached;

    const { holdings, totalValue } = await this.getValuedHoldings(portfolioId);
    const equalAllocation = 100 / holdings.length;

    const comparison: EqualWeightComparison = {
      portfolioId,
      calculatedAt: new Date(),
      totalValue,
      equalAllocation,
      holdings: holdings
        .map((h) => {
          const allocation = (h.currentValue / totalValue) * 100;
          return {
            symbol: h.symbol,
            value: h.currentValue,
            allocation,
            difference: allocation - equalAllocation,
            differenceValue: h.currentValue - totalValue / holdings.length,
          };
        })
        .sort((a, b) => b.value - a.value),
    };

    await redisCache.set(cacheKey, comparison, this.CACHE_TTL);
    return comparison;
  }

  /**
   * Get portfolio performance metrics with benchmark comparison
   */
  async getPortfolioPerformance(
    portfolioId: string,
    benchmark?: string,
    timeHorizon: TimeHorizon = "1Y",
  ): Promise<PortfolioPerformance> {
    const cacheKey = this.cacheKey(
      "performance",
      portfolioId,
      benchmark || "none",
      timeHorizon,
    );
    const cached = await redisCache.get<PortfolioPerformance>(cacheKey);
    if (cached) return cached;

    const { holdings, totalValue } = await this.getValuedHoldings(portfolioId);
    const days = this.timeHorizonToDays(timeHorizon);
    const historicalData = await this.getHistoricalDataForHoldings(
      holdings,
      days,
    );

    const portfolioReturns = this.calculatePortfolioReturns(
      holdings,
      historicalData,
    );

    // Calculate cumulative returns
    const cumulativeReturns: Array<{ date: Date; cumulativeReturn: number }> =
      [];
    let cumulative = 1;

    for (let i = 0; i < portfolioReturns.length; i++) {
      cumulative *= 1 + portfolioReturns[i];
      cumulativeReturns.push({
        date: new Date(
          Date.now() - (portfolioReturns.length - i) * 24 * 60 * 60 * 1000,
        ),
        cumulativeReturn: (cumulative - 1) * 100,
      });
    }

    const totalReturn = (cumulative - 1) * 100;
    const annualizedReturn =
      this.annualize(cumulative, portfolioReturns.length) * 100;

    // Calculate risk-adjusted returns
    const riskMetrics = await this.calculateRiskMetrics(
      portfolioId,
      timeHorizon,
    );

    // Benchmark comparison
    let benchmarkData;
    if (benchmark) {
      const benchmarkHistory = await marketDataService.getHistory(
        benchmark,
        AssetType.STOCK,
        TimeInterval.ONE_DAY,
        days,
      );
      const benchmarkReturns = this.calculateReturns(
        benchmarkHistory.data.map((d) => d.close),
      );

      let benchmarkCumulative = 1;
      for (const ret of benchmarkReturns) {
        benchmarkCumulative *= 1 + ret;
      }

      const benchmarkTotalReturn = (benchmarkCumulative - 1) * 100;
      const benchmarkAnnualizedReturn =
        this.annualize(benchmarkCumulative, benchmarkReturns.length) * 100;

      benchmarkData = {
        symbol: benchmark,
        returns: {
          total: benchmarkTotalReturn,
          annualized: benchmarkAnnualizedReturn,
        },
        alpha: riskMetrics.alpha,
        beta: riskMetrics.beta,
        trackingError: riskMetrics.trackingError,
        activeReturn: annualizedReturn - benchmarkAnnualizedReturn,
      };
    }

    // Top contributors and detractors
    const holdingReturns = holdings.map((h) => {
      const prices = historicalData.get(h.symbol) ?? [];
      const start = prices[0]?.close;
      const end = prices[prices.length - 1]?.close;
      if (!start || end === undefined) {
        return { symbol: h.symbol, contribution: 0 };
      }
      const holdingReturn = ((end - start) / start) * 100;
      return {
        symbol: h.symbol,
        contribution: holdingReturn * (h.currentValue / totalValue),
      };
    });

    const contributionOf = new Map(
      holdingReturns.map((h) => [h.symbol, h.contribution]),
    );
    const sectorContribution = this.groupBySector(holdings, totalValue).map(
      (s) => ({
        sector: s.sector,
        contribution: s.holdings.reduce(
          (sum, h) => sum + (contributionOf.get(h.symbol) ?? 0),
          0,
        ),
      }),
    );

    const sortedContributions = holdingReturns.sort(
      (a, b) => b.contribution - a.contribution,
    );
    const topContributors = sortedContributions.slice(0, 5);
    const topDetractors = sortedContributions.slice(-5).reverse();

    // Drawdown analysis
    const { maxDrawdown, currentDrawdown, averageDrawdown } =
      this.calculateDrawdowns(portfolioReturns);

    const performance: PortfolioPerformance = {
      portfolioId,
      timeHorizon,
      calculatedAt: new Date(),
      returns: {
        total: totalReturn,
        annualized: annualizedReturn,
        daily: portfolioReturns.map((ret, i) => ({
          date: new Date(
            Date.now() - (portfolioReturns.length - i) * 24 * 60 * 60 * 1000,
          ),
          return: ret * 100,
        })),
        cumulative: cumulativeReturns,
      },
      riskAdjustedReturns: {
        sharpeRatio: riskMetrics.sharpeRatio,
        sortinoRatio: riskMetrics.sortinoRatio,
        calmarRatio: riskMetrics.calmarRatio,
        informationRatio: riskMetrics.informationRatio,
      },
      benchmark: benchmarkData,
      attribution: {
        sectorContribution,
        topContributors,
        topDetractors,
      },
      drawdown: {
        current: currentDrawdown,
        maximum: maxDrawdown,
        averageDrawdown,
      },
      metadata: {
        startDate: new Date(Date.now() - days * 24 * 60 * 60 * 1000),
        endDate: new Date(),
        tradingDays: portfolioReturns.length,
      },
    };

    await redisCache.set(cacheKey, performance, this.CACHE_TTL);
    return performance;
  }

  // ============================================================================
  // HELPER METHODS
  // ============================================================================

  /**
   * Convert time horizon to number of days
   */
  /** Calendar days, which is what the price providers take. */
  private timeHorizonToDays(timeHorizon: TimeHorizon): number {
    const map: Record<TimeHorizon, number> = {
      "1M": 30,
      "3M": 91,
      "6M": 182,
      "1Y": 365,
      "3Y": 1095,
      "5Y": 1825,
    };
    return map[timeHorizon];
  }

  /** Yearly rate for a growth factor earned over `days` trading days. */
  private annualize(growth: number, days: number): number {
    return Math.pow(growth, TRADING_DAYS_PER_YEAR / days) - 1;
  }

  /**
   * Trims two daily series to their shared most recent stretch. Histories can
   * start on different days but end on the same one, so matching from the
   * front would compare different dates.
   */
  private alignToLatest(a: number[], b: number[]): [number[], number[]] {
    const length = Math.min(a.length, b.length);
    return [a.slice(a.length - length), b.slice(b.length - length)];
  }

  /**
   * Get historical data for all holdings
   */
  private async getHistoricalDataForHoldings(
    holdings: PortfolioHolding[],
    days: number,
  ): Promise<Map<string, PricePoint[]>> {
    const dataMap = new Map<string, PricePoint[]>();

    for (const holding of holdings) {
      try {
        const history = await marketDataService.getHistory(
          holding.symbol,
          AssetType.STOCK,
          TimeInterval.ONE_DAY,
          days,
        );
        const prices = history.data.map((d) => ({
          date: d.timestamp,
          close: d.close,
        }));
        dataMap.set(holding.symbol, prices);
      } catch (_error) {
        // PortfolioAnalytics error: Failed to get historical data for holding
        void _error;
      }
    }

    return dataMap;
  }

  /**
   * Calculate portfolio returns from holdings and historical data
   */
  private calculatePortfolioReturns(
    holdings: PortfolioHolding[],
    historicalData: Map<string, PricePoint[]>,
  ): number[] {
    if (holdings.length === 0) {
      throw new Error("Cannot calculate portfolio returns without holdings");
    }

    const holdingHistories = holdings.map((holding) => {
      const data = historicalData.get(holding.symbol);
      if (!data || data.length < 2) {
        throw new InsufficientPriceDataError(
          `There is not enough price history for ${holding.symbol}.`,
        );
      }
      return data;
    });
    const totalValue = holdings.reduce((sum, h) => sum + h.currentValue, 0);
    const weights = holdings.map((h) => h.currentValue / totalValue);

    // Get the minimum length across all holdings
    const minLength = Math.min(
      ...holdingHistories.map((data) => data.length),
    );
    // Keep the most recent stretch every holding has, so rows share a date.
    const aligned = holdingHistories.map((data) =>
      data.slice(data.length - minLength),
    );
    const portfolioReturns: number[] = [];

    for (let i = 1; i < minLength; i++) {
      let portfolioReturn = 0;

      for (let j = 0; j < holdings.length; j++) {
        const data = aligned[j];

        const prevPrice = data[i - 1].close;
        const currPrice = data[i].close;
        const holdingReturn = (currPrice - prevPrice) / prevPrice;

        portfolioReturn += weights[j] * holdingReturn;
      }

      portfolioReturns.push(portfolioReturn);
    }

    return portfolioReturns;
  }

  /**
   * Calculate returns from price array
   */
  private calculateReturns(prices: number[]): number[] {
    const returns: number[] = [];
    for (let i = 1; i < prices.length; i++) {
      returns.push((prices[i] - prices[i - 1]) / prices[i - 1]);
    }
    return returns;
  }

  /**
   * Calculate mean of array
   */
  private calculateMean(values: number[]): number {
    if (values.length === 0) return 0;
    return values.reduce((sum, v) => sum + v, 0) / values.length;
  }

  /**
   * Calculate standard deviation
   */
  private calculateStandardDeviation(values: number[]): number {
    if (values.length === 0) return 0;
    const mean = this.calculateMean(values);
    const squaredDiffs = values.map((v) => Math.pow(v - mean, 2));
    const variance = this.calculateMean(squaredDiffs);
    return Math.sqrt(variance);
  }

  /**
   * Calculate downside deviation (for Sortino ratio)
   */
  private calculateDownsideDeviation(
    returns: number[],
    targetReturn: number,
  ): number {
    const downsideReturns = returns
      .filter((r) => r < targetReturn)
      .map((r) => r - targetReturn);
    if (downsideReturns.length === 0) return 0;

    const squaredDownside = downsideReturns.map((r) => r * r);
    const variance = this.calculateMean(squaredDownside);
    return Math.sqrt(variance);
  }

  /**
   * Calculate VaR and CVaR using Monte Carlo simulation
   */
  private async calculateVaRCVaR(
    returns: number[],
    portfolioValue: number,
    iterations: number,
  ): Promise<{ var95: number; var99: number; cvar95: number; cvar99: number }> {
    const mean = this.calculateMean(returns);
    const stdDev = this.calculateStandardDeviation(returns);

    // Monte Carlo simulation
    const simulatedReturns: number[] = [];

    for (let i = 0; i < iterations; i++) {
      // Box-Muller transform for normal distribution
      const u1 = Math.random();
      const u2 = Math.random();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      const simulatedReturn = mean + z * stdDev;
      simulatedReturns.push(simulatedReturn);
    }

    // Sort returns
    simulatedReturns.sort((a, b) => a - b);

    // Calculate VaR at 95% and 99% confidence
    const var95Index = Math.floor(iterations * 0.05);
    const var99Index = Math.floor(iterations * 0.01);

    // A tail that is still a gain is no loss, not a loss of the same size.
    const loss = (dailyReturn: number) =>
      Math.max(0, -dailyReturn * portfolioValue);

    const var95 = loss(simulatedReturns[var95Index]);
    const var99 = loss(simulatedReturns[var99Index]);

    // Calculate CVaR (average of losses beyond VaR)
    const lossesBelow95 = simulatedReturns.slice(0, var95Index);
    const lossesBelow99 = simulatedReturns.slice(0, var99Index);

    const cvar95 = loss(this.calculateMean(lossesBelow95));
    const cvar99 = loss(this.calculateMean(lossesBelow99));

    return { var95, var99, cvar95, cvar99 };
  }

  /**
   * Calculate beta and alpha vs benchmark
   */
  private calculateBetaAlpha(
    portfolioReturns: number[],
    benchmarkReturns: number[],
    riskFreeRate: number,
  ): { beta: number | null; alpha: number | null; rSquared: number | null } {
    const [portReturns, benchReturns] = this.alignToLatest(
      portfolioReturns,
      benchmarkReturns,
    );

    const covariance = this.calculateCovariance(portReturns, benchReturns);
    const benchmarkVariance = Math.pow(
      this.calculateStandardDeviation(benchReturns),
      2,
    );

    // Guard: flat benchmark → benchmarkVariance = 0 → beta is undefined (Infinity/NaN)
    if (benchmarkVariance === 0 || !Number.isFinite(benchmarkVariance)) {
      return { beta: null, alpha: null, rSquared: null };
    }

    const beta = covariance / benchmarkVariance;

    const portfolioMean = this.calculateMean(portReturns);
    const benchmarkMean = this.calculateMean(benchReturns);
    const dailyRiskFreeRate = riskFreeRate / 252;

    const alpha =
      portfolioMean -
      dailyRiskFreeRate -
      beta * (benchmarkMean - dailyRiskFreeRate);

    // Calculate R-squared
    const correlation = this.calculateCorrelation(portReturns, benchReturns);
    const rSquared = correlation * correlation;

    return { beta, alpha: alpha * 252, rSquared }; // Annualize alpha
  }

  /**
   * Calculate covariance between two return series
   */
  private calculateCovariance(returns1: number[], returns2: number[]): number {
    const mean1 = this.calculateMean(returns1);
    const mean2 = this.calculateMean(returns2);

    const products = returns1.map(
      (r1, i) => (r1 - mean1) * (returns2[i] - mean2),
    );
    return this.calculateMean(products);
  }

  /**
   * Calculate correlation between two return series
   */
  private calculateCorrelation(returns1: number[], returns2: number[]): number {
    const covariance = this.calculateCovariance(returns1, returns2);
    const stdDev1 = this.calculateStandardDeviation(returns1);
    const stdDev2 = this.calculateStandardDeviation(returns2);

    if (stdDev1 === 0 || stdDev2 === 0) return 0;
    return covariance / (stdDev1 * stdDev2);
  }

  /**
   * Calculate tracking error
   */
  private calculateTrackingError(
    portfolioReturns: number[],
    benchmarkReturns: number[],
  ): number {
    const [own, benchmark] = this.alignToLatest(
      portfolioReturns,
      benchmarkReturns,
    );
    const differences = own.map((r, i) => r - benchmark[i]);
    return this.calculateStandardDeviation(differences) * Math.sqrt(252); // Annualize
  }

  /**
   * Calculate drawdowns
   */
  private calculateDrawdowns(returns: number[]): {
    maxDrawdown: number;
    currentDrawdown: number;
    averageDrawdown: number;
  } {
    let peak = 1;
    let maxDrawdown = 0;
    let currentValue = 1;
    const drawdowns: number[] = [];

    for (const ret of returns) {
      currentValue *= 1 + ret;

      if (currentValue > peak) {
        peak = currentValue;
      }

      const drawdown = (peak - currentValue) / peak;
      drawdowns.push(drawdown);

      if (drawdown > maxDrawdown) {
        maxDrawdown = drawdown;
      }
    }

    const currentDrawdown = drawdowns[drawdowns.length - 1] || 0;
    const averageDrawdown = this.calculateMean(drawdowns.filter((d) => d > 0));

    return { maxDrawdown, currentDrawdown, averageDrawdown };
  }

  /**
   * The sector saved with the holding, else a short list of large companies.
   * Anything else is unclassified. It used to be counted as technology.
   */
  private getSector(holding: PortfolioHolding): SectorType {
    const saved = SectorTypeSchema.safeParse(
      holding.sector?.trim().toLowerCase().replace(/[\s-]+/g, "_"),
    );
    if (saved.success) return saved.data;

    const sectorMap: Record<string, SectorType> = {
      // Technology
      AAPL: SectorType.TECHNOLOGY,
      MSFT: SectorType.TECHNOLOGY,
      NVDA: SectorType.TECHNOLOGY,
      AMD: SectorType.TECHNOLOGY,
      INTC: SectorType.TECHNOLOGY,
      ORCL: SectorType.TECHNOLOGY,
      CRM: SectorType.TECHNOLOGY,
      ADBE: SectorType.TECHNOLOGY,
      QCOM: SectorType.TECHNOLOGY,
      TXN: SectorType.TECHNOLOGY,
      // Communication Services
      GOOGL: SectorType.COMMUNICATION_SERVICES,
      GOOG: SectorType.COMMUNICATION_SERVICES,
      META: SectorType.COMMUNICATION_SERVICES,
      NFLX: SectorType.COMMUNICATION_SERVICES,
      DIS: SectorType.COMMUNICATION_SERVICES,
      T: SectorType.COMMUNICATION_SERVICES,
      VZ: SectorType.COMMUNICATION_SERVICES,
      CMCSA: SectorType.COMMUNICATION_SERVICES,
      // Consumer Discretionary
      AMZN: SectorType.CONSUMER_DISCRETIONARY,
      TSLA: SectorType.CONSUMER_DISCRETIONARY,
      HD: SectorType.CONSUMER_DISCRETIONARY,
      MCD: SectorType.CONSUMER_DISCRETIONARY,
      NKE: SectorType.CONSUMER_DISCRETIONARY,
      SBUX: SectorType.CONSUMER_DISCRETIONARY,
      TGT: SectorType.CONSUMER_DISCRETIONARY,
      // Consumer Staples
      PG: SectorType.CONSUMER_STAPLES,
      KO: SectorType.CONSUMER_STAPLES,
      PEP: SectorType.CONSUMER_STAPLES,
      WMT: SectorType.CONSUMER_STAPLES,
      COST: SectorType.CONSUMER_STAPLES,
      PM: SectorType.CONSUMER_STAPLES,
      // Healthcare
      JNJ: SectorType.HEALTHCARE,
      UNH: SectorType.HEALTHCARE,
      PFE: SectorType.HEALTHCARE,
      ABBV: SectorType.HEALTHCARE,
      MRK: SectorType.HEALTHCARE,
      TMO: SectorType.HEALTHCARE,
      ABT: SectorType.HEALTHCARE,
      // Financials
      JPM: SectorType.FINANCIALS,
      BAC: SectorType.FINANCIALS,
      WFC: SectorType.FINANCIALS,
      GS: SectorType.FINANCIALS,
      MS: SectorType.FINANCIALS,
      BRK: SectorType.FINANCIALS,
      V: SectorType.FINANCIALS,
      MA: SectorType.FINANCIALS,
      // Energy
      XOM: SectorType.ENERGY,
      CVX: SectorType.ENERGY,
      COP: SectorType.ENERGY,
      SLB: SectorType.ENERGY,
      // Industrials
      BA: SectorType.INDUSTRIALS,
      CAT: SectorType.INDUSTRIALS,
      GE: SectorType.INDUSTRIALS,
      HON: SectorType.INDUSTRIALS,
      UPS: SectorType.INDUSTRIALS,
      RTX: SectorType.INDUSTRIALS,
      // Materials
      LIN: SectorType.MATERIALS,
      APD: SectorType.MATERIALS,
      NEM: SectorType.MATERIALS,
      // Real Estate
      AMT: SectorType.REAL_ESTATE,
      PLD: SectorType.REAL_ESTATE,
      // Utilities
      NEE: SectorType.UTILITIES,
      DUK: SectorType.UTILITIES,
      SO: SectorType.UTILITIES,
    };

    return sectorMap[holding.symbol] ?? SectorType.UNCLASSIFIED;
  }
}
