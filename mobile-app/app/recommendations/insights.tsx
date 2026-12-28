/**
 * Insights, from GET /api/ai/insights, and the last seven days of spending,
 * from POST /api/financial/spending/analyze.
 *
 * The server writes an insight only when the member's own data supports it, so
 * somebody with no data gets none. An insight is { type, title, description }.
 * It has no saving, no action and no "new" flag, so none is shown.
 */
import React, { useCallback, useEffect, useState } from "react";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { formatMoney } from "../../src/components/marketplace/loan-math";
import {
  Body,
  Chips,
  Fact,
  LoadError,
  Loading,
  Page,
  Panel,
} from "../../src/components/marketplace/ui";
import {
  financialOverviewApi,
  type Insight,
  type SpendingAnalysisData,
} from "../../src/services/api/financial";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function lastSevenDays(): { startDate: string; endDate: string } {
  const end = Date.now();
  return {
    startDate: new Date(end - WEEK_MS).toISOString(),
    endDate: new Date(end).toISOString(),
  };
}

/** The four values the server's insight type can hold. */
const TYPE_LABELS: Record<string, string> = {
  observation: "Observation",
  suggestion: "Suggestion",
  warning: "Warning",
  celebration: "Win",
};

const FILTER_LABELS: Record<string, string> = {
  observation: "Observations",
  suggestion: "Suggestions",
  warning: "Warnings",
  celebration: "Wins",
};

/**
 * Null when there is nothing to say. The server sends 0 both for "no change"
 * and for "no earlier week to compare with", so 0 is not reported as either.
 */
function changeText(change: number | null | undefined): string | null {
  const percent = Math.round(Math.abs(change ?? 0));
  if (!percent) return null;
  return `${percent}% ${(change ?? 0) < 0 ? "less" : "more"} than the 7 days before`;
}

function Week({ week }: { week: SpendingAnalysisData | null }) {
  if (!week) {
    return (
      <Panel title="Last 7 days">
        <Body>We could not load your spending for this week.</Body>
      </Panel>
    );
  }
  const change = changeText(week.comparedToLastPeriod);
  const top = week.categories?.[0];
  return (
    <Panel title="Last 7 days">
      <Fact label="Spent" value={formatMoney(week.totalSpending)} />
      {change ? <Body>{change}</Body> : null}
      {top ? (
        <Fact
          label="Top category"
          value={`${top.name}, ${formatMoney(top.amount)}`}
        />
      ) : null}
    </Panel>
  );
}

export default function InsightsScreen() {
  const [insights, setInsights] = useState<Insight[]>([]);
  const [week, setWeek] = useState<SpendingAnalysisData | null>(null);
  const [status, setStatus] = useState<"loading" | "failed" | "ready">(
    "loading",
  );
  const [selected, setSelected] = useState("all");

  const load = useCallback(async () => {
    setStatus("loading");
    // Two separate reads. One failing must not hide what the other returned.
    const [found, spent] = await Promise.all([
      financialOverviewApi.getInsights().catch(() => null),
      financialOverviewApi
        .getSpendingAnalysis(lastSevenDays())
        .catch(() => null),
    ]);
    setWeek(spent?.success && spent.data ? spent.data : null);
    setInsights(found?.data?.insights ?? []);
    // A kind that is gone after a retry would leave an empty list.
    setSelected("all");
    setStatus(found?.success && found.data ? "ready" : "failed");
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Only the kinds this member has, so no filter leads to an empty list.
  const types = [...new Set(insights.map((insight) => insight.type))];
  const shown =
    selected === "all"
      ? insights
      : insights.filter((insight) => insight.type === selected);

  return (
    <Page header={<ScreenHeader title="Financial Insights" />}>
      {status === "loading" ? (
        <Loading label="Loading your insights" />
      ) : (
        <>
          <Week week={week} />
          {status === "failed" ? (
            <LoadError
              message="We could not load your insights."
              onRetry={() => void load()}
            />
          ) : insights.length === 0 ? (
            <Panel title="No insights yet">
              <Body>
                Link an account or set a goal, and insights about your spending
                and goals can appear here.
              </Body>
            </Panel>
          ) : (
            <>
              <Chips
                label="Filter insights"
                options={[
                  { id: "all", label: "All" },
                  ...types.map((id) => ({
                    id: id as string,
                    label: FILTER_LABELS[id] ?? id,
                  })),
                ]}
                selected={selected}
                onSelect={setSelected}
              />
              {shown.map((insight) => (
                <Panel key={insight.id} title={insight.title}>
                  <Body>{TYPE_LABELS[insight.type] ?? insight.type}</Body>
                  <Body>{insight.description}</Body>
                </Panel>
              ))}
            </>
          )}
        </>
      )}
    </Page>
  );
}
