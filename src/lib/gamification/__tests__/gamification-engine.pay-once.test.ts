/**
 * A check-in and a quest each pay once a day, including when two requests
 * arrive together. The fake below applies the filters it is given, so removing
 * the date or is_completed filter from the engine makes these fail.
 */

import { createClient } from "@supabase/supabase-js";
import { GamificationEngine } from "../gamification-engine";

jest.mock("@supabase/supabase-js", () => ({ createClient: jest.fn() }));

type Row = Record<string, unknown>;
type Outcome = { data: Row[] | null; error: { message: string } | null };

const USER = "user-1";
const QUEST = "quest-1";
const today = () => new Date().toISOString().split("T")[0];

class FakeQuery implements PromiseLike<Outcome> {
  private filters: ((row: Row) => boolean)[] = [];
  private patch: Row | null = null;
  private added: Row | null = null;
  private conflict: string[] | null = null;

  constructor(
    private readonly rows: Row[],
    private readonly failure: string | undefined,
  ) {}

  select() {
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  or(expression: string) {
    const day = expression.split("last_activity_date.lt.")[1];
    this.filters.push(
      (row) =>
        row.last_activity_date === null ||
        String(row.last_activity_date) < day,
    );
    return this;
  }
  insert(row: Row) {
    this.added = row;
    return this;
  }
  upsert(row: Row, options?: { onConflict?: string }) {
    this.added = row;
    this.conflict = options?.onConflict?.split(",") ?? null;
    return this;
  }
  update(patch: Row) {
    this.patch = patch;
    return this;
  }
  async single() {
    const { data, error } = this.run();
    return { data: data?.[0] ?? null, error };
  }
  then<A, B>(
    done?: ((value: Outcome) => A | PromiseLike<A>) | null,
    failed?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ) {
    return Promise.resolve(this.run()).then(done, failed);
  }

  private run(): Outcome {
    if (this.failure && (this.patch || this.added)) {
      return { data: null, error: { message: this.failure } };
    }
    const { added, conflict, patch } = this;
    if (added) {
      const exists = conflict
        ? this.rows.some((row) => conflict.every((c) => row[c] === added[c]))
        : false;
      if (!exists) this.rows.push({ is_completed: false, ...added });
      return { data: null, error: null };
    }
    const matched = this.rows.filter((row) => this.filters.every((f) => f(row)));
    if (patch) matched.forEach((row) => Object.assign(row, patch));
    return { data: matched.map((row) => ({ ...row })), error: null };
  }
}

function setup(options: { lastActivity?: string | null; failing?: string } = {}) {
  const tables: Record<string, Row[]> = {
    user_progress: [
      {
        user_id: USER,
        current_xp: 0,
        total_xp_earned: 0,
        current_level: 1,
        current_streak: 0,
        longest_streak: 0,
        last_activity_date: options.lastActivity ?? null,
        streak_multiplier: 1,
      },
    ],
    daily_quests: [
      { id: QUEST, name: "Log a transaction", xp_reward: 50, is_active: true },
      { id: "retired", name: "Old quest", xp_reward: 50, is_active: false },
    ],
    user_quest_progress: [],
    xp_transactions: [],
    badge_definitions: [],
    user_badges: [],
  };
  (createClient as jest.Mock).mockReturnValue({
    from: (table: string) =>
      new FakeQuery(
        tables[table],
        table === options.failing ? "database down" : undefined,
      ),
  });
  return {
    tables,
    engine: new GamificationEngine("https://test.supabase.co", "test-key"),
  };
}

describe("daily check-in", () => {
  it("records the first one of the day and reports later ones as repeats", async () => {
    const { engine } = setup();
    expect((await engine.updateStreak(USER)).alreadyRecordedToday).toBe(false);
    const repeat = await engine.updateStreak(USER);
    expect(repeat.alreadyRecordedToday).toBe(true);
    expect(repeat.currentStreak).toBe(1);
  });

  it("lets only one of two simultaneous check-ins count", async () => {
    const { engine } = setup();
    const results = await Promise.all([
      engine.updateStreak(USER),
      engine.updateStreak(USER),
    ]);
    expect(results.filter((r) => !r.alreadyRecordedToday)).toHaveLength(1);
    expect(results.map((r) => r.currentStreak)).toEqual([1, 1]);
  });

  it("fails when the check-in could not be saved", async () => {
    const { engine } = setup({ failing: "user_progress" });
    await expect(engine.updateStreak(USER)).rejects.toThrow("database down");
  });
});

describe("quest completion", () => {
  it("pays once, however many times it is asked", async () => {
    const { engine, tables } = setup();
    expect(await engine.completeQuest(USER, QUEST)).toEqual({
      success: true,
      xpEarned: 50,
    });
    expect(await engine.completeQuest(USER, QUEST)).toEqual({ success: false });
    expect(tables.xp_transactions).toHaveLength(1);
  });

  it("pays one of two simultaneous requests", async () => {
    const { engine, tables } = setup();
    const results = await Promise.all([
      engine.completeQuest(USER, QUEST),
      engine.completeQuest(USER, QUEST),
    ]);
    expect(results.filter((r) => r.success)).toHaveLength(1);
    expect(tables.xp_transactions).toHaveLength(1);
  });

  it("does not pay for a quest that is no longer offered", async () => {
    const { engine, tables } = setup();
    expect(await engine.completeQuest(USER, "retired")).toEqual({
      success: false,
    });
    expect(tables.xp_transactions).toHaveLength(0);
  });

  it("does not pay when the completion could not be saved", async () => {
    const { engine, tables } = setup({ failing: "user_quest_progress" });
    await expect(engine.completeQuest(USER, QUEST)).rejects.toThrow(
      "database down",
    );
    expect(tables.xp_transactions).toHaveLength(0);
  });

  it("fails rather than report XP that was not recorded", async () => {
    const { engine } = setup({ failing: "xp_transactions" });
    await expect(engine.completeQuest(USER, QUEST)).rejects.toThrow(
      "Failed to record XP",
    );
  });

  it("reports the time the quest was really completed", async () => {
    const { engine, tables } = setup();
    tables.user_quest_progress.push({
      user_id: USER,
      quest_id: QUEST,
      quest_date: today(),
      is_completed: true,
      completed_at: "2026-01-02T03:04:05Z",
      progress_value: 100,
    });
    const { completedAt, progress } = await engine.getDailyQuests(USER);
    expect(completedAt).toEqual({ [QUEST]: "2026-01-02T03:04:05Z" });
    expect(progress).toEqual({ [QUEST]: 100 });
  });
});
