import { toCoachDashboardView } from "@/lib/financial/coach-dashboard-view";

/**
 * The regression these cover: the screen read `dashboardData.snapshot.healthScore`
 * against an endpoint that returned `healthScore` at the top level and no
 * `snapshot` key, and threw for every user on every load.
 */

const snapshot = {
  healthScore: 72,
  healthGrade: "B" as const,
  netWorth: 41250,
  totalDebt: 18400,
  monthlyIncome: 6200,
  monthlyExpenses: 4800,
  savingsRate: 22.58,
  emergencyFundMonths: 3.4,
};

const rec = (over: Record<string, unknown> = {}) => ({
  id: "r1",
  type: "debt_payoff",
  priority: "medium",
  title: "Refinance the auto loan",
  description: "A lower rate is available for your credit tier.",
  rationale: "Your current APR is above market.",
  actionSteps: [
    { order: 2, title: "Compare three offers", description: "" },
    { order: 1, title: "Pull your current payoff quote", description: "" },
  ],
  ...over,
});

const response = (over: Record<string, unknown> = {}) => ({
  userId: "u1",
  generatedAt: new Date().toISOString(),
  healthScore: 72,
  healthTrend: "stable",
  topRecommendations: [rec()],
  pendingActionsCount: 1,
  activeGoals: 2,
  goalsOnTrack: 1,
  budgetHealth: "healthy",
  monthlyUnallocated: 1400,
  potentialSavings: 0,
  currentDebtProgress: 0,
  coachMessage: "You're making progress!",
  focusArea: "debt_payoff",
  snapshot,
  ...over,
});

describe("toCoachDashboardView", () => {
  it("reads the snapshot the endpoint now sends", () => {
    const view = toCoachDashboardView(response());
    expect(view.snapshot.healthScore).toBe(72);
    expect(view.snapshot.healthGrade).toBe("B");
    expect(view.snapshot.emergencyFundMonths).toBeCloseTo(3.4, 5);
  });

  it("throws when snapshot is absent, which is what the old response looked like", () => {
    const { snapshot: _omitted, ...withoutSnapshot } = response();
    void _omitted;
    // Before the server change this was every response. Failing loudly here
    // routes it to the screen's error state instead of a render-time TypeError.
    expect(() => toCoachDashboardView(withoutSnapshot)).toThrow();
  });

  it("maps topRecommendations onto the recommendations the screen renders", () => {
    const view = toCoachDashboardView(response());
    expect(view.recommendations).toHaveLength(1);
    expect(view.recommendations[0].title).toBe("Refinance the auto loan");
  });

  it("orders action text by step order, not array order", () => {
    // actionSteps arrive 2 then 1; the first action shown must be step 1.
    expect(toCoachDashboardView(response()).recommendations[0].action).toBe(
      "Pull your current payoff quote",
    );
  });

  it("ranks critical as the highest priority number-wise", () => {
    const view = toCoachDashboardView(
      response({ topRecommendations: [rec({ priority: "critical" }), rec({ id: "r2", priority: "low" })] }),
    );
    expect(view.recommendations[0].priority).toBe(1);
    expect(view.recommendations[1].priority).toBe(4);
  });

  it("badges a critical recommendation as a warning", () => {
    const view = toCoachDashboardView(
      response({ topRecommendations: [rec({ priority: "critical" })] }),
    );
    expect(view.recommendations[0].type).toBe("warning");
  });

  it("badges one carrying money as an opportunity and states the figure", () => {
    const view = toCoachDashboardView(
      response({ topRecommendations: [rec({ potentialSavings: 1200 })] }),
    );
    expect(view.recommendations[0].type).toBe("opportunity");
    expect(view.recommendations[0].impact).toContain("$1,200");
  });

  it("falls back to the rationale rather than inventing an impact figure", () => {
    const view = toCoachDashboardView(response());
    expect(view.recommendations[0].type).toBe("tip");
    expect(view.recommendations[0].impact).toBe("Your current APR is above market.");
  });

  it("derives criticalIssues only from critical recommendations", () => {
    const view = toCoachDashboardView(
      response({
        topRecommendations: [
          rec({ priority: "critical", title: "Card is past due" }),
          rec({ id: "r2", priority: "low", title: "Consider an HYSA" }),
        ],
      }),
    );
    expect(view.criticalIssues).toEqual(["Card is past due"]);
  });

  it("derives opportunities only where the server attached savings", () => {
    const view = toCoachDashboardView(
      response({
        topRecommendations: [
          rec({ potentialSavings: 340, title: "Switch cell plan" }),
          rec({ id: "r2", title: "No figure attached" }),
        ],
      }),
    );
    expect(view.opportunities).toHaveLength(1);
    expect(view.opportunities[0]).toContain("Switch cell plan");
    expect(view.opportunities[0]).toContain("$340");
  });

  it("leaves babySteps and actionPlans empty — no endpoint produces them", () => {
    const view = toCoachDashboardView(response());
    expect(view.babySteps).toEqual([]);
    expect(view.actionPlans).toEqual([]);
  });

  it("defaults an absent recommendation list to empty rather than throwing", () => {
    const { topRecommendations: _omitted, ...rest } = response();
    void _omitted;
    const view = toCoachDashboardView(rest);
    expect(view.recommendations).toEqual([]);
    expect(view.criticalIssues).toEqual([]);
  });

  it("rejects a malformed grade instead of rendering it", () => {
    expect(() =>
      toCoachDashboardView(response({ snapshot: { ...snapshot, healthGrade: "Z" } })),
    ).toThrow();
  });

  it("carries the coach message and focus area through", () => {
    const view = toCoachDashboardView(response());
    expect(view.coachMessage).toBe("You're making progress!");
    expect(view.focusArea).toBe("debt_payoff");
  });
});
