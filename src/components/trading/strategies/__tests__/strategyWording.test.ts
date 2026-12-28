import {
  categoryName,
  describeDistance,
  describeRule,
  describeSizing,
  holdingTime,
} from "../strategyWording";
import { BUILT_IN_STRATEGIES } from "@/lib/trading/strategies/strategy-store";

describe("describeRule", () => {
  it.each([
    [{ indicator: "close", operator: "crosses_above", value: "sma_20" }, "Closing price crosses above the 20-day average price"],
    [{ indicator: "rsi_14", operator: "lt", value: 30 }, "14-day RSI is below 30"],
    [{ indicator: "rsi", operator: "gt", value: 70, params: { period: 7 } }, "7-day RSI is above 70"],
    [{ indicator: "rsi", operator: "gt", value: 70 }, "14-day RSI is above 70"],
    [{ indicator: "macd", operator: "crosses_below", value: "macd_signal" }, "MACD crosses below the MACD signal line"],
    [{ indicator: "volume_ratio", operator: "gte", value: 2 }, "Shares traded against the 20-day average is at least 2 times"],
    [{ indicator: "gap_percent", operator: "lte", value: -1 }, "Gap between the open and the last close is at most -1%"],
    [{ indicator: "my_signal", operator: "eq", value: 1 }, "my signal equals 1"],
  ])("%j", (rule, words) => {
    expect(describeRule(rule)).toBe(words);
  });

  it.each([null, {}, { indicator: "close", operator: "near", value: 1 }, { indicator: "close", operator: "gt" }])(
    "says when it can't read %j",
    (rule) => expect(describeRule(rule)).toBe("A rule we can't read"),
  );

  it("can read every built-in rule", () => {
    const rules = BUILT_IN_STRATEGIES.flatMap(({ config }) => [
      ...(config.entryRules as unknown[]),
      ...(config.exitRules as unknown[]),
    ]).map(describeRule);
    expect(rules.length).toBeGreaterThan(20);
    expect(rules.join()).not.toMatch(/can't read|_|undefined/);
  });
});

it.each([
  [{ type: "percent", value: 3 }, "3%"],
  [{ type: "fixed", value: 5 }, "$5"],
  [{ type: "atr", value: 2 }, "2 times the average daily range"],
  [{ type: "risk_multiple", value: 3 }, "3 times the stop-loss distance"],
  [{ type: "other", value: 3 }, null],
  [{ type: "percent" }, null],
  [undefined, null],
])("describeDistance(%j)", (setting, words) => {
  expect(describeDistance(setting)).toBe(words);
});

it.each([
  [{ positionSizing: "risk_based" }, "Risks 1% of the money per trade, with at most 10% in one position"],
  [{ positionSizing: "percent", positionValue: 50 }, "10% of the money per trade"],
  [{ positionSizing: "percent" }, "10% of the money per trade"],
  [{ positionSizing: "fixed", positionValue: 2500 }, "$2,500 per trade"],
  [{ positionSizing: "fixed" }, "$10,000 per trade"],
  [{ positionSizing: "kelly" }, "2.5% of the money per trade"],
  [{}, "Not set"],
])("describeSizing(%j)", (config, words) => {
  expect(describeSizing(config)).toBe(words);
});

it("names categories and holding times in plain words", () => {
  expect(["pctt", "mean_reversion", "custom"].map(categoryName)).toEqual([
    "Trend pullback",
    "Mean reversion",
    "Custom",
  ]);
  expect(["swing", "position", "every_other_day"].map(holdingTime)).toEqual([
    "Holds for days to weeks",
    "Holds for weeks to months",
    "Every other day",
  ]);
});
