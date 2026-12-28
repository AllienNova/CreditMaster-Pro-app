/**
 * RSI Recovery Strategy
 *
 * Enters when RSI crosses back above 40 while price is under its 20-SMA and
 * above the lower Bollinger Band. Exits on overbought RSI. It does not compare
 * price lows with RSI lows, so it is not a divergence test; the id is older
 * than that finding and saved links use it.
 */

import type { StrategyDefinition } from "../strategy-types";

const rsiDivergence: StrategyDefinition = {
  id: "rsi-divergence",
  strategy: {
    name: "RSI Recovery",
    description:
      "Buys when momentum recovers from a weak spell while the price is still below its 20-day average. Sells when momentum becomes stretched.",

    entryRules: [
      {
        indicator: "rsi_14",
        operator: "crosses_above",
        value: 40,
      },
      {
        indicator: "close",
        operator: "lt",
        value: "sma_20",
      },
      {
        indicator: "close",
        operator: "gt",
        value: "bb_lower",
      },
    ],

    exitRules: [
      {
        indicator: "rsi_14",
        operator: "gt",
        value: 70,
      },
    ],

    positionSizing: "risk_based",

    stopLoss: { type: "percent", value: 4 },
    takeProfit: { type: "percent", value: 8 },

    tradingHours: { start: 9, end: 16 },
    daysOfWeek: [1, 2, 3, 4, 5],
  },

  metadata: {
    category: "mean_reversion",
    riskLevel: "medium",
    timeframe: "swing",
    idealConditions: ["ranging", "any"],
    indicators: ["RSI(14)", "SMA(20)", "Bollinger Bands(20,2)"],
    expectedReturnRange: { min: 10, max: 25 },
    expectedDrawdownRange: { min: 5, max: 15 },
    minCapital: 5000,
    author: "Fynvita",
    version: "1.0.0",
  },
};

export default rsiDivergence;
