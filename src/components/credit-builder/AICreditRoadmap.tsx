/**
 * The reader's recorded score history and credit builder actions, from
 * GET /api/financial/credit-builder/ai-roadmap.
 *
 * The route also returns target scores, dates and points per action. They are
 * not shown: nobody can promise what a step will do to a score (15 U.S.C.
 * 1679b(a)(3)).
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BODY_CLASS,
  EmptyPanel,
  ErrorPanel,
  HEADING_CLASS,
  LoadingPanel,
  PANEL_CLASS,
  SECONDARY_BUTTON_CLASS,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";

interface RoadmapAction {
  id: string;
  title: string;
  category: string;
  completed: boolean;
}

interface Roadmap {
  prioritizedActions: RoadmapAction[];
  progressMetrics: {
    currentScore: number;
    startingScore: number;
    daysElapsed: number;
  };
}

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; roadmap: Roadmap };

async function fetchRoadmap(): Promise<Roadmap> {
  const response = await fetch("/api/financial/credit-builder/ai-roadmap");
  if (!response.ok) throw new Error(`Status ${response.status}`);
  const body = (await response.json()) as { data?: Roadmap };
  if (!body.data) throw new Error("The response had no roadmap");
  return body.data;
}

function describeChange(change: number, days: number): string {
  const period = `over ${days} ${days === 1 ? "day" : "days"} on record`;
  if (change === 0) return `No change ${period}.`;
  return `${change > 0 ? "Up" : "Down"} ${Math.abs(change)} ${period}.`;
}

function ScoreHistory({ metrics }: { metrics: Roadmap["progressMetrics"] }) {
  const change = metrics.currentScore - metrics.startingScore;
  return (
    <div>
      <h3 className={SUBHEADING_CLASS}>Your latest recorded score</h3>
      <p className="mt-1 text-4xl font-bold text-gray-900 dark:text-white">
        {metrics.currentScore}
      </p>
      <p className={`mt-1 ${BODY_CLASS}`}>
        First recorded score: {metrics.startingScore}.{" "}
        {describeChange(change, metrics.daysElapsed)} Averaged across the
        bureaus on file.
      </p>
    </div>
  );
}

function ActionList({ actions }: { actions: RoadmapAction[] }) {
  if (actions.length === 0) {
    return <p className={BODY_CLASS}>You have no saved actions yet.</p>;
  }
  const done = actions.filter((action) => action.completed).length;
  return (
    <div>
      <h3 className={SUBHEADING_CLASS}>Your actions</h3>
      <p className={`mt-1 ${BODY_CLASS}`}>
        {done} of {actions.length} done
      </p>
      <ul className="mt-3 divide-y divide-gray-200 dark:divide-slate-700">
        {actions.map((action) => (
          <li key={action.id} className="flex justify-between gap-4 py-3">
            <span>
              <span className="block text-gray-900 dark:text-white">
                {action.title}
              </span>
              <span className={`capitalize ${BODY_CLASS}`}>
                {action.category.replace(/_/g, " ")}
              </span>
            </span>
            <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-slate-200">
              {action.completed ? "Done" : "To do"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AICreditRoadmap() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [expanded, setExpanded] = useState(true);

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      setState({ status: "ready", roadmap: await fetchRoadmap() });
    } catch {
      setState({ status: "error" });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.status === "loading") {
    return <LoadingPanel label="Loading your roadmap..." />;
  }
  if (state.status === "error") {
    return (
      <ErrorPanel message="We could not load your roadmap." onRetry={load} />
    );
  }

  const { prioritizedActions, progressMetrics } = state.roadmap;
  const hasScore = progressMetrics.currentScore > 0;
  if (!hasScore && prioritizedActions.length === 0) {
    return (
      <EmptyPanel
        title="Your roadmap starts with a credit score"
        actions={[{ href: "/credit-reports", label: "Go to credit reports" }]}
      >
        There is no score on your account yet. Once there is one, your score
        history and saved actions will show here.
      </EmptyPanel>
    );
  }

  return (
    <section className={PANEL_CLASS}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={HEADING_CLASS}>Your credit roadmap</h2>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className={SECONDARY_BUTTON_CLASS}
        >
          {expanded ? "Hide roadmap" : "Show roadmap"}
        </button>
      </div>
      {expanded && (
        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-2">
          {hasScore && <ScoreHistory metrics={progressMetrics} />}
          <ActionList actions={prioritizedActions} />
        </div>
      )}
    </section>
  );
}
