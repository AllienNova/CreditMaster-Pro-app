import { createBacktestEngine, type BacktestStrategy } from "../backtest-engine";
import { STRATEGY_LIBRARY } from "../../strategies";

const DAY_MS = 86_400_000;
const START = Date.UTC(2026, 0, 1);
const WINDOW = { startDate: new Date(START), endDate: new Date(START + 400 * DAY_MS) };

type Bar = { open: number; high: number; low: number; close: number; volume: number };
const flat = (price: number): Bar => ({
  open: price,
  high: price,
  low: price,
  close: price,
  volume: 1_000_000,
});
const dated = (bars: Bar[], start = START) =>
  bars.map((bar, i) => ({ ...bar, timestamp: start + i * DAY_MS }));

/** 60 flat bars so every average is ready, then the bars under test. */
const afterWarmUp = (bars: Bar[]) => dated([...Array(60).fill(flat(100)), ...bars]);

const buyAbove100: BacktestStrategy = {
  name: "Buy above 100",
  entryRules: [{ indicator: "close", operator: "gt", value: 100 }],
  exitRules: [{ indicator: "close", operator: "lt", value: 1 }],
  positionSizing: "percent",
};

async function run(bars: ReturnType<typeof dated>, strategy: BacktestStrategy, config = {}) {
  const engine = createBacktestEngine({
    ...WINDOW,
    initialCapital: 10_000,
    slippageBps: 0,
    ...config,
  });
  engine.loadData("X", bars);
  return engine.runBacktest("X", strategy);
}

/** A year of prices that swings, so rules built on indicators have something to fire on. */
function swinging() {
  let close = 100;
  return dated(
    Array.from({ length: 300 }, (_, i) => {
      const open = close * (1 + 0.004 * Math.sin(i * 1.7));
      close = 100 + 20 * Math.sin(i / 14) + i * 0.08 + 2 * Math.sin(i * 2.3);
      return {
        open,
        high: Math.max(open, close) + 1,
        low: Math.min(open, close) - 1,
        close,
        volume: i % 9 === 0 ? 3_000_000 : 1_000_000,
      };
    }),
  );
}

describe("indicators in rules", () => {
  it.each(["sma_20", "ema_50", "rsi_14", "macd", "macd_signal", "atr_7", "bb_upper"])(
    "reads %s",
    async (indicator) => {
      const { totalTrades } = await run(swinging(), {
        ...buyAbove100,
        entryRules: [{ indicator, operator: "gt", value: -1_000 }],
      });
      expect(totalTrades).toBe(1);
    },
  );

  it("takes the period from params when the name has none", async () => {
    const { totalTrades } = await run(swinging(), {
      ...buyAbove100,
      entryRules: [{ indicator: "rsi", operator: "gt", value: 0, params: { period: 7 } }],
    });
    expect(totalTrades).toBe(1);
  });

  it("lets the built-in strategies trade", async () => {
    const trades = await Promise.all(
      STRATEGY_LIBRARY.map(async ({ strategy }) => (await run(swinging(), strategy)).totalTrades),
    );
    expect(trades.filter((count) => count > 0).length).toBeGreaterThanOrEqual(5);
  });
});

it("keeps the default year when the dates are passed as undefined", async () => {
  const recent = dated(Array(100).fill(flat(100)), Date.now() - 200 * DAY_MS);
  const engine = createBacktestEngine({ startDate: undefined, endDate: undefined });
  engine.loadData("X", recent);
  await expect(engine.runBacktest("X", buyAbove100)).resolves.toMatchObject({ totalTrades: 0 });
});

describe("the equity line", () => {
  it("does not move when a position opens at the price it is worth", async () => {
    const result = await run(afterWarmUp([flat(101), flat(101), flat(101)]), buyAbove100);
    expect(result.equityCurve.map(({ equity }) => equity)).toEqual(
      Array(result.equityCurve.length).fill(10_000),
    );
    expect(result.maxDrawdown).toBe(0);
  });

  it("ends at the starting money plus what the trades made", async () => {
    // 9 shares at 101 (10% of 10,000), sold at 121.
    const result = await run(afterWarmUp([flat(101), flat(111), flat(121)]), buyAbove100, {
      commissionPerTrade: 5,
    });
    expect(result.totalReturn).toBeCloseTo(9 * 20 - 5);
    expect(result.equityCurve.at(-1)?.equity).toBeCloseTo(10_000 + result.totalReturn);
  });
});

describe("exits", () => {
  const entry = flat(101);

  it("fills a stop at the open when the price gaps through it", async () => {
    const { trades } = await run(afterWarmUp([entry, flat(80)]), {
      ...buyAbove100,
      stopLoss: { type: "percent", value: 5 },
    });
    expect(trades[0]).toMatchObject({ exitReason: "Stop Loss", exitPrice: 80 });
  });

  it("keeps an ATR stop where it was set at entry", async () => {
    // Range is 1 at entry, so the stop sits 2 x ATR below 101. Wide days
    // afterwards must not push it further away.
    const wide = { open: 101, high: 111, low: 100.9, close: 101, volume: 1 };
    const { trades } = await run(
      afterWarmUp([entry, wide, wide, { ...wide, low: 100 }]),
      { ...buyAbove100, stopLoss: { type: "atr", value: 2 } },
    );
    expect(trades[0].exitReason).toBe("Stop Loss");
    expect(trades[0].exitPrice).toBeGreaterThan(100);
  });

  it("measures a reward multiple against the strategy's own stop", async () => {
    const { trades } = await run(afterWarmUp([entry, { ...flat(101), high: 140 }]), {
      ...buyAbove100,
      stopLoss: { type: "percent", value: 10 },
      takeProfit: { type: "risk_multiple", value: 2 },
    });
    expect(trades[0].exitReason).toBe("Take Profit");
    expect(trades[0].exitPrice).toBeCloseTo(101 * 1.2);
  });

  it("follows the price up with a trailing stop once it is active", async () => {
    const { trades } = await run(
      afterWarmUp([entry, flat(120), flat(150), { ...flat(140), low: 134 }]),
      { ...buyAbove100, trailingStop: { type: "percent", value: 10, activation: 15 } },
    );
    expect(trades[0].exitReason).toBe("Trailing Stop");
    expect(trades[0].exitPrice).toBeCloseTo(135);
  });

  it("leaves the trailing stop off until the price has moved far enough", async () => {
    const { trades } = await run(
      afterWarmUp([entry, flat(110), flat(95)]),
      { ...buyAbove100, trailingStop: { type: "percent", value: 10, activation: 15 } },
    );
    expect(trades[0].exitReason).toBe("End of Test");
  });
});

describe("position size", () => {
  it("risks 1% of the money against the strategy's own stop", async () => {
    // Risking 100 with a 20% stop (20.2 a share) buys 4 shares.
    const { trades } = await run(afterWarmUp([flat(101)]), {
      ...buyAbove100,
      positionSizing: "risk_based",
      stopLoss: { type: "percent", value: 20 },
    });
    expect(trades[0].quantity).toBe(4);
  });

  it("never puts more than the position limit into one trade", async () => {
    const { trades } = await run(afterWarmUp([flat(101)]), {
      ...buyAbove100,
      positionSizing: "risk_based",
      stopLoss: { type: "percent", value: 0.5 },
    });
    expect(trades[0].quantity).toBe(9);
  });

  it("skips a trade too small to buy one share", async () => {
    const result = await run(afterWarmUp([flat(5_000)]), buyAbove100);
    expect(result.totalTrades).toBe(0);
  });
});

describe("bars before the start date", () => {
  const start = new Date(START + 250 * DAY_MS);
  const startsRising: BacktestStrategy = {
    ...buyAbove100,
    entryRules: [{ indicator: "close", operator: "gt", value: "sma_200" }],
  };

  it("feed the averages but are never traded", async () => {
    const bars = dated(Array.from({ length: 300 }, (_, i) => flat(100 + i)));
    const { trades, equityCurve } = await run(bars, startsRising, { startDate: start });
    expect(trades[0].entryDate).toEqual(start);
    expect(equityCurve).toHaveLength(50);
  });

  it("are not enough on their own", async () => {
    const bars = dated(Array(100).fill(flat(100)));
    await expect(run(bars, startsRising, { startDate: start })).rejects.toThrow("No data loaded");
  });

  it("stay out of the walk-forward windows", async () => {
    const engine = createBacktestEngine({ ...WINDOW, startDate: start });
    engine.loadData("X", dated(Array(400).fill(flat(100))));
    await expect(engine.runWalkForward("X", startsRising, 2)).rejects.toThrow("got 150");
  });
});

describe("volume and gap rules", () => {
  const rule = (indicator: string, operator: "gte" | "lte", value: number): BacktestStrategy => ({
    ...buyAbove100,
    entryRules: [{ indicator, operator, value }],
  });

  it("compares volume with the 20 days before", async () => {
    const busy = { ...flat(100), volume: 2_000_000 };
    const { trades } = await run(
      afterWarmUp([flat(100), busy, flat(100)]),
      rule("volume_ratio", "gte", 2),
    );
    expect(trades).toHaveLength(1);
    expect(trades[0].entryDate).toEqual(new Date(START + 61 * DAY_MS));
  });

  it("measures the open against the last close", async () => {
    const small = { ...flat(100), open: 99.5 };
    const gap = { ...flat(100), open: 98.9 };
    const { trades } = await run(
      afterWarmUp([small, gap, flat(100)]),
      rule("gap_percent", "lte", -1),
    );
    expect(trades[0].entryDate).toEqual(new Date(START + 61 * DAY_MS));
  });

  it("never fires when no volume was reported", async () => {
    const silent = Array(60).fill({ ...flat(100), volume: 0 });
    const { totalTrades } = await run(dated(silent), rule("volume_ratio", "gte", 0));
    expect(totalTrades).toBe(0);
  });
});
