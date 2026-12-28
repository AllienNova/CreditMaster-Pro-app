/**
 * Advanced Portfolio Analytics Type Definitions
 *
 * Phase 5.2.1: Type definitions for Modern Portfolio Theory implementation
 * Risk metrics, concentration, correlation and equal-weight comparison
 */

import { z } from "zod";

// ============================================================================
// ENUMS
// ============================================================================

/**
 * GICS Sector Classification (11 sectors)
 */
export enum SectorType {
  TECHNOLOGY = "technology",
  HEALTHCARE = "healthcare",
  FINANCIALS = "financials",
  ENERGY = "energy",
  CONSUMER_DISCRETIONARY = "consumer_discretionary",
  CONSUMER_STAPLES = "consumer_staples",
  INDUSTRIALS = "industrials",
  MATERIALS = "materials",
  REAL_ESTATE = "real_estate",
  UTILITIES = "utilities",
  COMMUNICATION_SERVICES = "communication_services",
  /** No sector is known for the holding, such as a broad index fund. */
  UNCLASSIFIED = "unclassified",
}

/**
 * Time horizons for analytics calculations
 */
export type TimeHorizon = "1M" | "3M" | "6M" | "1Y" | "3Y" | "5Y";

// ============================================================================
// ZOD SCHEMAS
// ============================================================================

export const SectorTypeSchema = z.nativeEnum(SectorType);
export const TimeHorizonSchema = z.enum(["1M", "3M", "6M", "1Y", "3Y", "5Y"]);

// ============================================================================
// RISK METRICS
// ============================================================================

/**
 * Comprehensive risk metrics for portfolio analysis
 */
export const RiskMetricsSchema = z.object({
  portfolioId: z.string().uuid(),
  timeHorizon: TimeHorizonSchema,
  calculatedAt: z.date(),

  // Value at Risk: dollars that could be lost in one day
  valueAtRisk: z.object({
    var95: z.number(), // 95% confidence VaR
    var99: z.number(), // 99% confidence VaR
    confidenceLevel: z.number().min(0).max(1),
    timeHorizonDays: z.number().positive(),
  }),

  // Conditional Value at Risk (Expected Shortfall)
  conditionalVaR: z.object({
    cvar95: z.number(), // 95% confidence CVaR
    cvar99: z.number(), // 99% confidence CVaR
    expectedShortfall: z.number(),
  }),

  // Risk-adjusted return metrics — null when the denominator is 0 (mathematically undefined)
  sharpeRatio: z.number().nullable(), // null when annualizedVolatility = 0
  sortinoRatio: z.number().nullable(), // null when downsideDeviation = 0
  calmarRatio: z.number().nullable(), // null when maxDrawdown = 0

  // Market risk metrics — null when benchmarkVariance = 0 (flat benchmark series)
  beta: z.number().nullable(), // null when benchmarkVariance = 0
  alpha: z.number().nullable(), // null when benchmarkVariance = 0 (alpha depends on beta)
  rSquared: z.number().min(0).max(1).nullable(), // null when benchmarkVariance = 0

  // Volatility metrics
  volatility: z.object({
    daily: z.number(),
    annualized: z.number(),
    downside: z.number(), // Downside deviation
  }),

  // Drawdown metrics
  maxDrawdown: z.number(), // Maximum peak-to-trough decline
  currentDrawdown: z.number(), // Current drawdown from peak
  averageDrawdown: z.number(),

  // Additional metrics
  trackingError: z.number(), // Deviation from benchmark
  informationRatio: z.number().nullable(), // null when trackingError = 0

  metadata: z.object({
    riskFreeRate: z.number(),
    benchmark: z.string().optional(),
    monteCarloIterations: z.number().default(10000),
    /** Daily returns the figures were worked out from. */
    observedDays: z.number().nonnegative(),
  }),
});

export type RiskMetrics = z.infer<typeof RiskMetricsSchema>;

// ============================================================================
// DIVERSIFICATION SCORING
// ============================================================================

/**
 * Sector allocation and exposure
 */
export const SectorExposureSchema = z.object({
  sector: SectorTypeSchema,
  allocation: z.number().min(0).max(100), // Percentage
  value: z.number().nonnegative(),
  holdings: z.array(
    z.object({
      symbol: z.string(),
      allocation: z.number(),
    }),
  ),
});

export type SectorExposure = z.infer<typeof SectorExposureSchema>;

/** How much of a portfolio sits in few holdings or few sectors. */
export const ConcentrationReportSchema = z.object({
  portfolioId: z.string().uuid(),
  calculatedAt: z.date(),
  numberOfHoldings: z.number().positive(),
  largestHolding: z.object({
    symbol: z.string(),
    allocation: z.number().min(0).max(100),
  }),
  top5Allocation: z.number().min(0).max(100),
  top10Allocation: z.number().min(0).max(100),
  /** Known sectors only; unclassified holdings are listed in `sectors`. */
  numberOfSectors: z.number().nonnegative(),
  sectors: z.array(SectorExposureSchema),
});

export type ConcentrationReport = z.infer<typeof ConcentrationReportSchema>;

// ============================================================================
// CORRELATION ANALYSIS
// ============================================================================

/**
 * Correlation matrix for portfolio holdings
 */
export const CorrelationMatrixSchema = z.object({
  portfolioId: z.string().uuid(),
  timeHorizon: TimeHorizonSchema,
  calculatedAt: z.date(),

  // Correlation pairs
  correlations: z.array(
    z.object({
      symbol1: z.string(),
      symbol2: z.string(),
      correlation: z.number().min(-1).max(1), // Pearson correlation coefficient
      covariance: z.number(),
    }),
  ),

  // Summary statistics
  averageCorrelation: z.number().min(-1).max(1),
  maxCorrelation: z.number().min(-1).max(1),
  minCorrelation: z.number().min(-1).max(1),

  // Highly correlated pairs (|correlation| > 0.7)
  highlyCorrelatedPairs: z.array(
    z.object({
      symbol1: z.string(),
      symbol2: z.string(),
      correlation: z.number(),
    }),
  ),

  // Eigenvalues for principal component analysis
  eigenvalues: z.array(z.number()).optional(),

  metadata: z.object({
    dataPoints: z.number().positive(),
    missingDataHandling: z.string(),
  }),
});

export type CorrelationMatrix = z.infer<typeof CorrelationMatrixSchema>;

// EQUAL WEIGHT COMPARISON
// ============================================================================

/** Each holding's share of the portfolio against an equal split. */
export const EqualWeightComparisonSchema = z.object({
  portfolioId: z.string().uuid(),
  calculatedAt: z.date(),
  totalValue: z.number().positive(),
  equalAllocation: z.number().min(0).max(100),
  holdings: z.array(
    z.object({
      symbol: z.string(),
      value: z.number().nonnegative(),
      allocation: z.number().min(0).max(100),
      /** Percentage points above (or, if negative, below) an equal share. */
      difference: z.number(),
      differenceValue: z.number(),
    }),
  ),
});

export type EqualWeightComparison = z.infer<typeof EqualWeightComparisonSchema>;

// ============================================================================
// PORTFOLIO PERFORMANCE
// ============================================================================

/**
 * Portfolio performance metrics with benchmark comparison
 */
export const PortfolioPerformanceSchema = z.object({
  portfolioId: z.string().uuid(),
  timeHorizon: TimeHorizonSchema,
  calculatedAt: z.date(),

  // Returns
  returns: z.object({
    total: z.number(), // Total return percentage
    annualized: z.number(), // Annualized return
    daily: z.array(
      z.object({
        date: z.date(),
        return: z.number(),
      }),
    ),
    cumulative: z.array(
      z.object({
        date: z.date(),
        cumulativeReturn: z.number(),
      }),
    ),
  }),

  // Risk-adjusted returns — fields are null when denominators are 0 (see RiskMetricsSchema)
  riskAdjustedReturns: z.object({
    sharpeRatio: z.number().nullable(),
    sortinoRatio: z.number().nullable(),
    calmarRatio: z.number().nullable(),
    informationRatio: z.number().nullable(),
  }),

  // Benchmark comparison
  benchmark: z
    .object({
      symbol: z.string(),
      returns: z.object({
        total: z.number(),
        annualized: z.number(),
      }),
      alpha: z.number().nullable(), // null when benchmarkVariance = 0
      beta: z.number().nullable(), // null when benchmarkVariance = 0
      trackingError: z.number(),
      activeReturn: z.number(), // Portfolio return - Benchmark return
    })
    .optional(),

  // Performance attribution
  attribution: z.object({
    sectorContribution: z.array(
      z.object({
        sector: SectorTypeSchema,
        contribution: z.number(),
      }),
    ),
    topContributors: z.array(
      z.object({
        symbol: z.string(),
        contribution: z.number(),
      }),
    ),
    topDetractors: z.array(
      z.object({
        symbol: z.string(),
        contribution: z.number(),
      }),
    ),
  }),

  // Drawdown analysis
  drawdown: z.object({
    current: z.number(),
    maximum: z.number(),
    averageDrawdown: z.number(),
    recoveryTime: z.number().optional(), // Days to recover from max drawdown
  }),

  metadata: z.object({
    startDate: z.date(),
    endDate: z.date(),
    tradingDays: z.number().positive(),
  }),
});

export type PortfolioPerformance = z.infer<typeof PortfolioPerformanceSchema>;

// ============================================================================
// ANALYTICS FILTERS
// ============================================================================

/**
 * Filters for analytics queries
 */
export const AnalyticsFiltersSchema = z.object({
  portfolioId: z.string().uuid(),
  timeHorizon: TimeHorizonSchema.default("1Y"),
  benchmark: z.string().optional(), // Benchmark symbol (e.g., 'SPY', '^GSPC')
  riskFreeRate: z.number().min(0).max(1).default(0.04), // Default 4% annual
  startDate: z.date().optional(),
  endDate: z.date().optional(),
  includeCache: z.boolean().default(true),
});

export type AnalyticsFilters = z.infer<typeof AnalyticsFiltersSchema>;
