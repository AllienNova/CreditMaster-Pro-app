import { WeeklySummaryService } from "../weekly-summary-service";

const mockFrom = jest.fn();
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ from: (table: string) => mockFrom(table) }),
}));

const DAY_MS = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString();

/** Every query resolves to the table's rows, however it is filtered. */
function tableOf(rows: unknown[]) {
  const chain: unknown = new Proxy(
    {},
    {
      get: (_target, key) =>
        key === "then"
          ? (resolve: (value: unknown) => void) => resolve({ data: rows, error: null })
          : key === "single" || key === "maybeSingle"
            ? async () => ({ data: null, error: null })
            : () => chain,
    },
  );
  return chain;
}

it("never counts a goal without a date as at risk", async () => {
  const goals = [
    { name: "Someday", target_date: null, current_amount: 0 },
    { name: "Late", target_date: inDays(10), current_amount: 1 },
    { name: "Ahead", target_date: inDays(90), current_amount: 99 },
  ].map((goal) => ({ target_amount: 100, created_at: inDays(-90), ...goal }));
  mockFrom.mockImplementation((table: string) =>
    tableOf(table === "financial_goals" ? goals : []),
  );

  const summary = await new WeeklySummaryService("http://db", "key")
    .generateWeeklySummary("user-1");

  expect(summary.goals).toMatchObject({ goalsOnTrack: 2, goalsAtRisk: 1 });
  expect(summary.goals.highlights.map((h) => h.daysToTarget)).toEqual([null, 10, 90]);
});
