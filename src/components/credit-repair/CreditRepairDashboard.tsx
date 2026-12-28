/**
 * Things worth checking on the reader's report, from
 * GET /api/credit-repair/quick-wins.
 *
 * That API also returns an `impact` and a `successRate` for each item. Both are
 * constants, not measurements of this reader's report, so they are not shown.
 * The 0-100 "repair score" was removed for the same reason: with no report on
 * file its formula gave a near-perfect grade.
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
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

interface CheckItem {
  id: string;
  title: string;
  description: string;
  steps: string[];
}

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; items: CheckItem[] };

const TOOL_FOR_ITEM: Record<string, { href: string; label: string }> = {
  pay_down_utilization: {
    href: "/credit-repair/cards",
    label: "Open card utilization",
  },
  remove_inquiries: {
    href: "/credit-repair/inquiries",
    label: "Open inquiry disputes",
  },
  dispute_errors: { href: "/disputes", label: "Open disputes" },
  optimize_payment_timing: {
    href: "/credit-repair/payments",
    label: "Open payment timing",
  },
};

export default function CreditRepairDashboard() {
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const response = await fetch("/api/credit-repair/quick-wins");
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const body = (await response.json()) as { data: CheckItem[] };
      setState({ status: "ready", items: body.data });
    } catch {
      setState({ status: "error" });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.status === "loading") {
    return <LoadingPanel label="Checking your reports..." />;
  }
  if (state.status === "error") {
    return (
      <ErrorPanel
        message="We could not check your reports."
        onRetry={() => void load()}
      />
    );
  }
  if (state.items.length === 0) {
    return (
      <EmptyPanel
        title="Worth checking"
        actions={[{ href: "/credit-reports", label: "Go to credit reports" }]}
      >
        Nothing to check yet. Add a credit report to get started.
      </EmptyPanel>
    );
  }

  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>Worth checking</h2>
      <ul className="mt-4 space-y-4">
        {state.items.map((item) => {
          const tool = TOOL_FOR_ITEM[item.id];
          return (
            <li
              key={item.id}
              className="rounded-lg border border-gray-200 p-4 dark:border-slate-700"
            >
              <h3 className={SUBHEADING_CLASS}>{item.title}</h3>
              <p className={`mt-1 ${BODY_CLASS}`}>{item.description}</p>
              <ol className={`mt-3 list-decimal space-y-1 pl-5 ${BODY_CLASS}`}>
                {item.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              {tool && (
                <Link
                  href={tool.href}
                  className={`mt-4 ${SECONDARY_BUTTON_CLASS}`}
                >
                  {tool.label}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
