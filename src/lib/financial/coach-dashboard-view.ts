import { z } from "zod";

/**
 * Adapter between GET /api/ai/financial-coach/dashboard and the coach screen.
 *
 * WHY THIS EXISTS. The screen read `dashboardData.snapshot.healthScore`. The
 * endpoint returns `CoachDashboard`, which had no `snapshot` at all — the score
 * sits at the top level. Because the screen's local interface declared
 * `snapshot: FinancialSnapshot` as required, TypeScript asserted it was there
 * and every render threw `Cannot read properties of undefined (reading
 * 'healthScore')`. Measured in the dogfood sweep against a live signed-in
 * session; the screen has never rendered.
 *
 * The endpoint is the real implementation — it composes financialContextEngine,
 * recommendationEngine and goalPlanner, and the mobile coach screen consumes it
 * too. So the server keeps its contract, gains `snapshot` additively from
 * context it had already loaded, and the screen is adapted to it here.
 *
 * WHAT IS NOT BACKED BY THE SERVER. The screen also renders `babySteps` and
 * `actionPlans`. No endpoint produces either, and inventing their content would
 * be a product decision dressed as a bug fix, so they map to empty arrays and
 * their sections stay hidden. That gap is recorded rather than papered over —
 * see docs/specs/dogfood-findings-20260915.md.
 */

const recommendationStepSchema = z.object({
  order: z.number(),
  title: z.string(),
  description: z.string(),
});

const serverRecommendationSchema = z.object({
  id: z.string(),
  type: z.string(),
  priority: z.enum(["critical", "high", "medium", "low"]),
  title: z.string(),
  description: z.string(),
  rationale: z.string().default(""),
  potentialSavings: z.number().optional(),
  potentialReturn: z.number().optional(),
  actionSteps: z.array(recommendationStepSchema.partial()).default([]),
});

const snapshotSchema = z.object({
  healthScore: z.number().nullable(),
  healthGrade: z.enum(["A", "B", "C", "D", "F"]).nullable(),
  netWorth: z.number(),
  totalDebt: z.number(),
  monthlyIncome: z.number(),
  monthlyExpenses: z.number(),
  savingsRate: z.number(),
  emergencyFundMonths: z.number(),
});

export const coachDashboardResponseSchema = z.object({
  snapshot: snapshotSchema,
  topRecommendations: z.array(serverRecommendationSchema).default([]),
  coachMessage: z.string().default(""),
  focusArea: z.string().default("general"),
});

export type CoachDashboardResponse = z.infer<
  typeof coachDashboardResponseSchema
>;

export interface CoachSnapshotView {
  healthScore: number | null;
  healthGrade: string | null;
  netWorth: number;
  totalDebt: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  savingsRate: number;
  emergencyFundMonths: number;
}

export interface CoachRecommendationView {
  id: string;
  type: "opportunity" | "warning" | "tip";
  title: string;
  description: string;
  impact: string;
  action: string;
  priority: number;
}

/**
 * The screen renders these two sections, and no endpoint fills them. The types
 * are kept so the render tree stays valid and the UI survives until a server
 * capability exists — at which point only the mapping below changes. They are
 * empty at runtime, and the sections are hidden rather than shown blank.
 */
export interface CoachBabyStepView {
  step: number;
  title: string;
  description: string;
  completed: boolean;
  progress: number;
}

export interface CoachActionPlanView {
  id: string;
  title: string;
  description: string;
  priority: "critical" | "high" | "medium" | "low";
  category: string;
  estimatedImpact: string;
  timeframe: string;
  steps: string[];
  completed: boolean;
}

export interface CoachDashboardView {
  snapshot: CoachSnapshotView;
  recommendations: CoachRecommendationView[];
  criticalIssues: string[];
  opportunities: string[];
  babySteps: CoachBabyStepView[];
  actionPlans: CoachActionPlanView[];
  coachMessage: string;
  focusArea: string;
}

/** The screen sorts ascending, so critical must be the smallest number. */
const PRIORITY_RANK: Record<string, number> = {
  critical: 1,
  high: 2,
  medium: 3,
  low: 4,
};

/**
 * The screen's three-way badge is about how a suggestion reads, not what domain
 * it belongs to: a critical item is a warning, one with money attached is an
 * opportunity, the rest are tips.
 */
function toBadge(
  rec: z.infer<typeof serverRecommendationSchema>,
): CoachRecommendationView["type"] {
  if (rec.priority === "critical") return "warning";
  if ((rec.potentialSavings ?? 0) > 0 || (rec.potentialReturn ?? 0) > 0) {
    return "opportunity";
  }
  return "tip";
}

function currency(value: number): string {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
}

/**
 * Impact is stated only when the server attached a figure. An empty string is
 * correct where there is none — a placeholder like "Potential impact" would be
 * the fabrication `audit:screen-data` exists to catch.
 */
function toImpact(rec: z.infer<typeof serverRecommendationSchema>): string {
  if ((rec.potentialSavings ?? 0) > 0) {
    return `Saves about ${currency(rec.potentialSavings as number)}`;
  }
  if ((rec.potentialReturn ?? 0) > 0) {
    return `Returns about ${currency(rec.potentialReturn as number)}`;
  }
  return rec.rationale;
}

function toAction(rec: z.infer<typeof serverRecommendationSchema>): string {
  const first = [...rec.actionSteps]
    .filter((s) => typeof s.order === "number")
    .sort((a, b) => (a.order as number) - (b.order as number))[0];
  return first?.title ?? first?.description ?? "";
}

export function toCoachDashboardView(raw: unknown): CoachDashboardView {
  const parsed = coachDashboardResponseSchema.parse(raw);

  const recommendations = parsed.topRecommendations.map((rec) => ({
    id: rec.id,
    type: toBadge(rec),
    title: rec.title,
    description: rec.description,
    impact: toImpact(rec),
    action: toAction(rec),
    priority: PRIORITY_RANK[rec.priority] ?? 4,
  }));

  return {
    snapshot: parsed.snapshot,
    recommendations,
    // Both lists re-present recommendations the server already produced; they
    // do not introduce any figure the server did not send.
    criticalIssues: parsed.topRecommendations
      .filter((r) => r.priority === "critical")
      .map((r) => r.title),
    opportunities: parsed.topRecommendations
      .filter((r) => (r.potentialSavings ?? 0) > 0)
      .map((r) => `${r.title} — ${currency(r.potentialSavings as number)}`),
    babySteps: [],
    actionPlans: [],
    coachMessage: parsed.coachMessage,
    focusArea: parsed.focusArea,
  };
}
