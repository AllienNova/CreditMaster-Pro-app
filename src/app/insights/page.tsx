/** Insights, action items and spending analysis from useAIInsights. */

"use client";

import { useState, type ReactNode } from "react";
import { InsightCard, NudgeToast } from "@/components/ai";
import {
  BODY_CLASS,
  EmptyPanel,
  ErrorPanel,
  formatDollars,
  HEADING_CLASS,
  LoadingPanel,
  PageHeader,
  PANEL_CLASS,
  SECONDARY_BUTTON_CLASS,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";
import { useAIInsights } from "@/hooks/useAIInsights";

type InsightsState = ReturnType<typeof useAIInsights>;
type Insights = NonNullable<InsightsState["insights"]>;
type Spending = NonNullable<InsightsState["spendingAnalysis"]>;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className={`mb-4 ${HEADING_CLASS}`}>{title}</h2>
      {children}
    </section>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className={BODY_CLASS}>{label}</dt>
      <dd className="text-2xl font-bold text-gray-900 dark:text-white">
        {value}
      </dd>
    </div>
  );
}

function Personality({ personality }: { personality: Insights["personality"] }) {
  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>Your money style</h2>
      <p className="mt-2 capitalize text-gray-900 dark:text-white">
        {personality?.type?.replace(/_/g, " ")}
      </p>
      {typeof personality?.riskScore === "number" && (
        <p className={BODY_CLASS}>
          Comfort with risk: {personality.riskScore} out of 10
        </p>
      )}
    </section>
  );
}

function SpendingPanel({ spending }: { spending: Spending }) {
  const recommendations = spending.recommendations ?? [];
  return (
    <div className={PANEL_CLASS}>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Figure label="Total analyzed" value={formatDollars(spending.totalSpending ?? 0)} />
        <Figure label="Transactions" value={String(spending.transactionCount ?? 0)} />
        <Figure label="Average transaction" value={formatDollars(spending.averageTransaction ?? 0)} />
      </dl>
      {recommendations.length > 0 && (
        <>
          <h3 className={`mt-6 ${SUBHEADING_CLASS}`}>Suggestions</h3>
          <ul className={`mt-2 list-disc space-y-1 pl-5 ${BODY_CLASS}`}>
            {recommendations.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function InsightList({ insights }: { insights: Insights["insights"] }) {
  const [dismissed, setDismissed] = useState<ReadonlySet<number>>(new Set());
  return (
    <div className="space-y-4">
      {insights.map((insight, index) =>
        dismissed.has(index) ? null : (
          <InsightCard
            key={index}
            insight={insight}
            onDismiss={() => setDismissed(new Set([...dismissed, index]))}
          />
        ),
      )}
    </div>
  );
}

function Content({ state }: { state: InsightsState }) {
  const { insights, nudges, spendingAnalysis, respondToNudge } = state;
  const hasSpending = (spendingAnalysis?.transactionCount ?? 0) > 0;
  const list = insights?.insights ?? [];
  const actions = insights?.coaching?.suggestedActions ?? [];
  const isEmpty =
    !insights?.personality?.type &&
    !hasSpending &&
    nudges.length + list.length + actions.length === 0;

  if (isEmpty) {
    return (
      <EmptyPanel
        title="Nothing to show right now"
        actions={[
          { href: "/financial/transactions", label: "Go to transactions" },
          { href: "/financial/accounts", label: "Go to accounts" },
        ]}
      >
        Insights come from the accounts and transactions you have added.
      </EmptyPanel>
    );
  }

  return (
    <div className="space-y-8">
      {insights?.personality?.type && (
        <Personality personality={insights.personality} />
      )}
      {nudges.length > 0 && (
        <Section title="Action items">
          <div className="space-y-3">
            {nudges.map((nudge) => (
              <NudgeToast
                key={nudge.id}
                nudge={nudge}
                onAccept={() => respondToNudge(nudge.id, "accepted")}
                onDismiss={() => respondToNudge(nudge.id, "dismissed")}
                onSnooze={() => respondToNudge(nudge.id, "snoozed")}
              />
            ))}
          </div>
        </Section>
      )}
      {list.length > 0 && (
        <Section title="Your insights">
          <InsightList insights={list} />
        </Section>
      )}
      {spendingAnalysis && hasSpending && (
        <Section title="Spending">
          <SpendingPanel spending={spendingAnalysis} />
        </Section>
      )}
      {actions.length > 0 && (
        <Section title="Suggested actions">
          <ul className={`divide-y divide-gray-200 dark:divide-slate-700 ${PANEL_CLASS}`}>
            {actions.map((action) => (
              <li key={action.title} className="py-3">
                <p className="font-medium text-gray-900 dark:text-white">
                  {action.title}
                </p>
                <p className={BODY_CLASS}>{action.description}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

export default function InsightsPage() {
  const state = useAIInsights();
  const { loading, error, refreshInsights } = state;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Insights">
        What your accounts and transactions show.
      </PageHeader>
      {loading && <LoadingPanel label="Loading your insights..." />}
      {!loading && error && (
        <ErrorPanel
          message="We could not load your insights."
          onRetry={refreshInsights}
        />
      )}
      {!loading && !error && (
        <>
          <button
            type="button"
            onClick={refreshInsights}
            className={`mb-6 ${SECONDARY_BUTTON_CLASS}`}
          >
            Refresh
          </button>
          <Content state={state} />
        </>
      )}
    </div>
  );
}
