const rows: Record<string, { data: unknown; error: unknown }> = {};
const filters: unknown[] = [];

jest.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: {
    from: (table: string) => ({
      select: () => ({
        eq: (...args: unknown[]) => {
          filters.push([table, ...args]);
          return { maybeSingle: async () => rows[table] };
        },
      }),
    }),
  },
}));

import { isUserKillSwitchOn, readTradingStop } from "../trading-stop";

const store = (killSwitch: unknown, halted: unknown) => {
  rows.user_risk_settings = { data: { kill_switch: killSwitch }, error: null };
  rows.trading_accounts = { data: { trading_halted: halted }, error: null };
};

describe("readTradingStop", () => {
  beforeEach(() => {
    filters.length = 0;
  });

  it("allows trading when neither record stops it, reading only this person's rows", async () => {
    store({ active: false }, false);
    expect(await readTradingStop("user-1")).toBeNull();
    expect(filters).toEqual([
      ["user_risk_settings", "user_id", "user-1"],
      ["trading_accounts", "user_id", "user-1"],
    ]);
  });

  it("allows trading when the person has neither row", async () => {
    rows.user_risk_settings = { data: null, error: null };
    rows.trading_accounts = { data: null, error: null };
    expect(await readTradingStop("user-1")).toBeNull();
  });

  it("stops on the person's own switch", async () => {
    store({ active: true, reason: "Manual activation" }, false);
    expect(await readTradingStop("user-1")).toMatchObject({ source: "user" });
  });

  it("stops on the server's halt", async () => {
    store({ active: false }, true);
    expect(await readTradingStop("user-1")).toMatchObject({ source: "server" });
  });

  it("counts a switch it cannot understand as on", async () => {
    store({}, false);
    expect(await isUserKillSwitchOn("user-1")).toBe(true);
  });

  it.each(["user_risk_settings", "trading_accounts"])(
    "throws when %s cannot be read",
    async (table) => {
      store({ active: false }, false);
      rows[table] = { data: null, error: { message: "down" } };
      await expect(readTradingStop("user-1")).rejects.toThrow(`${table} read failed: down`);
    },
  );
});
