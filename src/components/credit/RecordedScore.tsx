/** The reader's average recorded score, from GET /api/credit-monitoring. */

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BODY_CLASS,
  ErrorPanel,
  HEADING_CLASS,
  LoadingPanel,
  PANEL_CLASS,
} from "./ScreenParts";

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; score: number };

async function fetchAverageScore(): Promise<number> {
  const response = await fetch("/api/credit-monitoring");
  if (!response.ok) throw new Error(`Status ${response.status}`);
  const body = (await response.json()) as { data?: { averageScore?: number } };
  return body.data?.averageScore ?? 0;
}

export function RecordedScore() {
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      setState({ status: "ready", score: await fetchAverageScore() });
    } catch {
      setState({ status: "error" });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.status === "loading") {
    return <LoadingPanel label="Loading your score..." />;
  }
  if (state.status === "error") {
    return <ErrorPanel message="We could not load your score." onRetry={load} />;
  }
  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>Your score</h2>
      {state.score > 0 ? (
        <>
          <p className="mt-2 text-4xl font-bold text-gray-900 dark:text-white">
            {state.score}
          </p>
          <p className={BODY_CLASS}>
            Average of the latest score on file from each bureau.
          </p>
        </>
      ) : (
        <p className={`mt-2 ${BODY_CLASS}`}>
          There is no score on your account yet. Your{" "}
          <Link href="/credit-reports" className="font-medium text-emerald-700 underline">
            credit reports
          </Link>{" "}
          page shows any reports we have.
        </p>
      )}
    </section>
  );
}
