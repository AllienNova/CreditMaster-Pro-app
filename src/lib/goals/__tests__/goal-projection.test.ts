/**
 * Tests for savings-goal projections.
 *
 * The route this supports used to return an "85% probability of achieving"
 * every goal, plus risk factors like "Irregular income patterns", from a
 * hardcoded object. These tests pin the arithmetic that replaced it, and pin
 * the cases where a figure is genuinely unknown — so "no contribution set"
 * can never quietly render as "contributing nothing", and no probability
 * creeps back in.
 */

import {
  monthlyContribution,
  normaliseFrequency,
  projectGoal,
  summariseGoals,
  type GoalInput,
} from "../goal-projection";

const NOW = new Date("2026-09-16T00:00:00.000Z");

/** The module's own month length, so target dates are exact, not approximate. */
const MS_PER_MONTH = (365.25 / 12) * 24 * 60 * 60 * 1000;
const monthsFromNow = (n: number) =>
  new Date(NOW.getTime() + n * MS_PER_MONTH).toISOString();

const goal = (over: Partial<GoalInput> = {}): GoalInput => ({
  id: "goal-1",
  name: "Emergency Fund",
  targetAmount: 10000,
  currentAmount: 2000,
  targetDate: null,
  autoSaveEnabled: true,
  autoSaveAmount: 200,
  autoSaveFrequency: "monthly",
  status: "active",
  ...over,
});

describe("normaliseFrequency", () => {
  it("accepts the frequencies the column actually holds", () => {
    for (const f of ["daily", "weekly", "biweekly", "monthly", "quarterly", "annually"]) {
      expect(normaliseFrequency(f)).toBe(f);
    }
  });

  it("is case- and whitespace-insensitive", () => {
    expect(normaliseFrequency("  MONTHLY ")).toBe("monthly");
  });

  it("returns null for anything it does not recognise", () => {
    for (const raw of ["fortnightly", "", "   ", null, undefined]) {
      expect(normaliseFrequency(raw)).toBeNull();
    }
  });
});

describe("monthlyContribution", () => {
  it.each([
    ["monthly", 200, 200],
    ["weekly", 50, 217.4],
    ["biweekly", 100, 217.4],
    ["quarterly", 300, 100],
    ["annually", 1200, 100],
    ["daily", 10, 304.38],
  ])("normalises %s to a monthly figure", (frequency, amount, expected) => {
    expect(
      monthlyContribution(goal({ autoSaveFrequency: frequency, autoSaveAmount: amount })),
    ).toBe(expected);
  });

  it("is null — not zero — when auto-save is off", () => {
    // Zero would render as a user contributing nothing, which is a different
    // statement from having set nothing up.
    expect(monthlyContribution(goal({ autoSaveEnabled: false }))).toBeNull();
    expect(monthlyContribution(goal({ autoSaveEnabled: null }))).toBeNull();
  });

  it("is null when no usable amount is recorded", () => {
    for (const amount of [null, 0, -50, NaN]) {
      expect(monthlyContribution(goal({ autoSaveAmount: amount }))).toBeNull();
    }
  });

  it("is null when the frequency is missing or unrecognised", () => {
    expect(monthlyContribution(goal({ autoSaveFrequency: null }))).toBeNull();
    expect(monthlyContribution(goal({ autoSaveFrequency: "fortnightly" }))).toBeNull();
  });
});

describe("projectGoal", () => {
  it("divides what is left by what is going in", () => {
    const p = projectGoal(goal({ targetAmount: 10000, currentAmount: 2000 }), NOW);
    expect(p.remaining).toBe(8000);
    expect(p.currentContribution).toBe(200);
    expect(p.monthsAtCurrentRate).toBe(40);
    expect(p.complete).toBe(false);
  });

  it("dates the completion from the months it computed", () => {
    const p = projectGoal(goal({ targetAmount: 4000, currentAmount: 0 }), NOW);
    expect(p.monthsAtCurrentRate).toBe(20);
    expect(new Date(p.projectedCompletion!).getTime()).toBeCloseTo(
      NOW.getTime() + 20 * MS_PER_MONTH,
      -3,
    );
  });

  it("reports a funded goal as complete rather than projecting it", () => {
    const p = projectGoal(goal({ targetAmount: 5000, currentAmount: 5000 }), NOW);
    expect(p.complete).toBe(true);
    expect(p.remaining).toBe(0);
    expect(p.monthsAtCurrentRate).toBeNull();
    expect(p.projectedCompletion).toBe(NOW.toISOString());
  });

  it("treats an overfunded goal as complete, not as negative remaining", () => {
    const p = projectGoal(goal({ targetAmount: 5000, currentAmount: 6000 }), NOW);
    expect(p.remaining).toBe(0);
    expect(p.complete).toBe(true);
  });

  it("projects no completion when nothing is being contributed", () => {
    const p = projectGoal(goal({ autoSaveEnabled: false }), NOW);
    expect(p.currentContribution).toBeNull();
    expect(p.monthsAtCurrentRate).toBeNull();
    expect(p.projectedCompletion).toBeNull();
  });

  it("computes the contribution that would land on the chosen date", () => {
    const p = projectGoal(
      goal({
        targetAmount: 8000,
        currentAmount: 2000,
        targetDate: monthsFromNow(12),
      }),
      NOW,
    );
    expect(p.remaining).toBe(6000);
    expect(p.requiredContribution).toBe(500);
  });

  it("states how many months late the current rate arrives", () => {
    const p = projectGoal(
      goal({
        targetAmount: 8000,
        currentAmount: 2000,
        targetDate: monthsFromNow(12),
      }),
      NOW,
    );
    // 6000 left at 200/mo is 30 months against a 12-month date.
    expect(p.monthsAtCurrentRate).toBe(30);
    expect(p.monthsBehind).toBe(18);
  });

  it("reports a goal arriving early as negative, not as behind", () => {
    const p = projectGoal(
      goal({
        targetAmount: 8000,
        currentAmount: 2000,
        targetDate: monthsFromNow(12),
        autoSaveAmount: 1000,
      }),
      NOW,
    );
    expect(p.monthsAtCurrentRate).toBe(6);
    expect(p.monthsBehind).toBe(-6);
  });

  it("does not compute a required contribution for a date already passed", () => {
    // Dividing by a negative remaining time would produce a negative monthly
    // figure and render as a recommendation.
    const p = projectGoal(goal({ targetDate: monthsFromNow(-3) }), NOW);
    expect(p.requiredContribution).toBeNull();
    expect(p.monthsBehind).toBeNull();
  });

  it("leaves the target-date figures null when no date was chosen", () => {
    const p = projectGoal(goal({ targetDate: null }), NOW);
    expect(p.targetDate).toBeNull();
    expect(p.requiredContribution).toBeNull();
    expect(p.monthsBehind).toBeNull();
  });

  it("ignores an unparseable target date instead of projecting from NaN", () => {
    const p = projectGoal(goal({ targetDate: "not a date" }), NOW);
    expect(p.targetDate).toBeNull();
    expect(p.requiredContribution).toBeNull();
  });

  it("marks a goal with nothing going in as certain to miss its date", () => {
    // monthsBehind has no finite value here, but the goal will definitely
    // miss. Keying "will miss" off `monthsBehind > 0` hid exactly this case.
    const p = projectGoal(
      goal({ autoSaveEnabled: false, targetDate: monthsFromNow(6) }),
      NOW,
    );
    expect(p.currentContribution).toBeNull();
    expect(p.monthsBehind).toBeNull();
    expect(p.willMissTargetDate).toBe(true);
    // It still reports what would hit the date.
    expect(p.requiredContribution).toBeCloseTo(8000 / 6, 0);
  });

  it("does not mark an on-track goal as missing its date", () => {
    const p = projectGoal(
      goal({ targetDate: monthsFromNow(12), autoSaveAmount: 1000 }),
      NOW,
    );
    expect(p.willMissTargetDate).toBe(false);
  });

  it("does not mark a goal with no chosen date as missing one", () => {
    expect(
      projectGoal(goal({ autoSaveEnabled: false, targetDate: null }), NOW)
        .willMissTargetDate,
    ).toBe(false);
  });

  it("does not mark a funded goal as missing its date", () => {
    const p = projectGoal(
      goal({ currentAmount: 10000, targetDate: monthsFromNow(1) }),
      NOW,
    );
    expect(p.complete).toBe(true);
    expect(p.willMissTargetDate).toBe(false);
  });

  it("never exposes a probability or confidence", () => {
    // The removed fabrication. If a field like this reappears, this fails.
    const p = projectGoal(goal(), NOW) as unknown as Record<string, unknown>;
    expect(p.probability).toBeUndefined();
    expect(p.confidence).toBeUndefined();
    expect(p.confidenceScore).toBeUndefined();
    expect(p.riskFactors).toBeUndefined();
  });
});

describe("summariseGoals", () => {
  it("sums the contributions actually configured", () => {
    const s = summariseGoals(
      [
        goal({ id: "a", autoSaveAmount: 200 }),
        goal({ id: "b", autoSaveAmount: 250 }),
        goal({ id: "c", autoSaveEnabled: false }),
      ],
      NOW,
    );
    expect(s.totalMonthlyAutoSave).toBe(450);
    expect(s.autoSaveEnabled).toBe(true);
    expect(s.projections).toHaveLength(3);
  });

  it("excludes cancelled goals from the projections entirely", () => {
    const s = summariseGoals(
      [goal({ id: "a" }), goal({ id: "b", status: "cancelled" })],
      NOW,
    );
    expect(s.projections.map((p) => p.goalId)).toEqual(["a"]);
  });

  it("treats a missing status as active rather than dropping the goal", () => {
    const s = summariseGoals([goal({ status: null })], NOW);
    expect(s.projections).toHaveLength(1);
  });

  it("lists only the goals that will miss their date", () => {
    const s = summariseGoals(
      [
        // 8000 left at 200/mo = 40 months, against 12. Late.
        goal({ id: "late", targetDate: monthsFromNow(12) }),
        // 8000 left at 2000/mo = 4 months, against 12. Early.
        goal({ id: "early", targetDate: monthsFromNow(12), autoSaveAmount: 2000 }),
        // No date chosen, so nothing to be late against.
        goal({ id: "undated", targetDate: null }),
        // Nothing going in against a date 6 months out: certain to miss, and
        // it must appear here even though `monthsBehind` is null.
        goal({
          id: "unfunded",
          targetDate: monthsFromNow(6),
          autoSaveEnabled: false,
        }),
      ],
      NOW,
    );
    expect(s.behindSchedule.map((p) => p.goalId)).toEqual(["late", "unfunded"]);
  });

  it("reports no auto-save rather than zero savings for an empty list", () => {
    const s = summariseGoals([], NOW);
    expect(s.autoSaveEnabled).toBe(false);
    expect(s.totalMonthlyAutoSave).toBe(0);
    expect(s.projections).toEqual([]);
    expect(s.behindSchedule).toEqual([]);
  });

  it("reports no auto-save when every goal has it switched off", () => {
    const s = summariseGoals([goal({ autoSaveEnabled: false })], NOW);
    expect(s.autoSaveEnabled).toBe(false);
    expect(s.totalMonthlyAutoSave).toBe(0);
  });
});
