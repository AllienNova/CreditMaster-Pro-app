/**
 * The reader's repair plan, from GET /api/financial/credit-repair/ai-strategy.
 *
 * It says what to do and why. It shows no points, no odds and no projected
 * score, because none of those can be known for one person's report.
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import type { RepairStrategy } from "@/lib/credit-repair/repair-strategy";
import {
  BODY_CLASS,
  EmptyPanel,
  ErrorPanel,
  HEADING_CLASS,
  LoadingPanel,
  PANEL_CLASS,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; plan: RepairStrategy };

const PRIORITY_LABEL = {
  critical: "Do first",
  high: "Do next",
} as const;

function Bullets({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="text-sm font-medium text-gray-900 dark:text-white">
        {title}
      </p>
      <ul className={`mt-1 list-disc space-y-1 pl-5 ${BODY_CLASS}`}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function PlanView({ plan }: { plan: RepairStrategy }) {
  return (
    <section className={`${PANEL_CLASS} space-y-6`}>
      <div>
        <h2 className={HEADING_CLASS}>Your repair plan</h2>
        <p className={`mt-1 ${BODY_CLASS}`}>
          Based on the credit accounts on file. Only dispute what is actually
          wrong. Nobody can promise how a score will change.
        </p>
      </div>

      <ol className="space-y-4">
        {plan.prioritizedActions.map((action) => (
          <li
            key={action.id}
            className="space-y-2 rounded-lg border border-gray-200 p-4 dark:border-slate-700"
          >
            <p className="text-xs font-semibold text-gray-600 dark:text-slate-300">
              {PRIORITY_LABEL[action.priority]}
            </p>
            <h3 className={SUBHEADING_CLASS}>{action.title}</h3>
            <p className={BODY_CLASS}>{action.description}</p>
            <Bullets
              title={
                action.category === "dispute" ? "What to check" : "Steps"
              }
              items={action.steps}
            />
            <p className={BODY_CLASS}>
              {action.timeframe}. Cost: {action.cost}.
            </p>
          </li>
        ))}
      </ol>

      {plan.strategyOptimizations.length > 1 && (
        <div>
          <h3 className={SUBHEADING_CLASS}>Ways to approach it</h3>
          <ul className="mt-3 grid gap-4 md:grid-cols-3">
            {plan.strategyOptimizations.map((option) => (
              <li key={option.id} className="space-y-2">
                <h4 className="font-medium text-gray-900 dark:text-white">
                  {option.strategy}
                </h4>
                <p className={BODY_CLASS}>{option.description}</p>
                <Bullets title="Good" items={option.pros} />
                <Bullets title="Keep in mind" items={option.cons} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default function AICreditRepairStrategy() {
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const response = await fetch("/api/financial/credit-repair/ai-strategy");
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const body = (await response.json()) as { data: RepairStrategy };
      setState({ status: "ready", plan: body.data });
    } catch {
      setState({ status: "error" });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.status === "loading") {
    return <LoadingPanel label="Loading your repair plan..." />;
  }
  if (state.status === "error") {
    return (
      <ErrorPanel
        message="We could not load your repair plan."
        onRetry={() => void load()}
      />
    );
  }
  if (state.plan.prioritizedActions.length === 0) {
    return (
      <EmptyPanel
        title="Your repair plan"
        actions={[
          { href: "/credit-reports", label: "Go to credit reports" },
          { href: "/disputes", label: "Go to disputes" },
        ]}
      >
        There is nothing to plan yet. Either no credit accounts are on file, or
        none of them have a problem we can point to.
      </EmptyPanel>
    );
  }
  return <PlanView plan={state.plan} />;
}
