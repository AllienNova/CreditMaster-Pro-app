/**
 * What the reader's own credit accounts show, from
 * GET /api/financial/credit/ai-insights.
 *
 * No predicted score and no points per action: neither can be computed from an
 * account snapshot, and CROA bars misleading result claims (15 U.S.C.
 * 1679b(a)(3)).
 */

"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  BODY_CLASS,
  ErrorPanel,
  HEADING_CLASS,
  LoadingPanel,
  PANEL_CLASS,
  SECONDARY_BUTTON_CLASS,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";
import { useAuth } from "@/hooks/useAuth";

interface FactorImpact {
  factor: string;
  currentImpact: "positive" | "negative" | "neutral";
  /** The factor's published weight in a score, signed by currentImpact. */
  impactScore: number;
  description: string;
  recommendation: string;
}

interface Opportunity {
  id: string;
  title: string;
  description: string;
  difficulty: "easy" | "medium" | "hard";
}

interface InsightAlert {
  id: string;
  severity: "high" | "medium" | "low";
  title: string;
  description: string;
  date: string;
}

interface CreditInsights {
  factorAnalysis: FactorImpact[];
  improvementOpportunities: Opportunity[];
  alerts: InsightAlert[];
  overallHealthScore: number;
  recommendedActions: string[];
}

const IMPACT_LABELS = {
  positive: "Helping",
  negative: "Holding you back",
  neutral: "Neutral",
} as const;

const BADGE_CLASS =
  "shrink-0 rounded-full border border-gray-300 px-2 py-0.5 text-xs font-medium capitalize text-gray-700 dark:border-slate-600 dark:text-slate-200";

async function fetchInsights(): Promise<CreditInsights> {
  const response = await fetch("/api/financial/credit/ai-insights");
  if (!response.ok) throw new Error(`Status ${response.status}`);
  const body = (await response.json()) as {
    data?: CreditInsights;
    degraded?: boolean;
  };
  if (!body.data || body.degraded) throw new Error("No insights returned");
  return body.data;
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-6">
      <h3 className={SUBHEADING_CLASS}>{title}</h3>
      {children}
    </div>
  );
}

function Row({
  title,
  badge,
  children,
}: {
  title: string;
  badge: string;
  children: ReactNode;
}) {
  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-3">
        <span className="font-medium text-gray-900 dark:text-white">
          {title}
        </span>
        <span className={BADGE_CLASS}>{badge}</span>
      </div>
      <div className={`mt-1 space-y-1 ${BODY_CLASS}`}>{children}</div>
    </li>
  );
}

const LIST_CLASS = "mt-2 divide-y divide-gray-200 dark:divide-slate-700";

function InsightDetails({ data }: { data: CreditInsights }) {
  return (
    <>
      <p className="mt-6 text-gray-900 dark:text-white">
        Credit Health Score:{" "}
        <span className="text-2xl font-bold">{data.overallHealthScore}/100</span>
      </p>
      <p className={BODY_CLASS}>
        Our own measure of the factors below. It is not a credit score.
      </p>

      {data.factorAnalysis.length > 0 && (
        <Block title="Factor Impact Analysis">
          <ul className={LIST_CLASS}>
            {data.factorAnalysis.slice(0, 4).map((factor) => (
              <Row
                key={factor.factor}
                title={factor.factor}
                badge={IMPACT_LABELS[factor.currentImpact]}
              >
                <p>{factor.description}</p>
                <p>{factor.recommendation}</p>
                <p>
                  Makes up about {Math.abs(factor.impactScore)}% of a typical
                  score.
                </p>
              </Row>
            ))}
          </ul>
        </Block>
      )}

      {data.improvementOpportunities.length > 0 && (
        <Block title="Top Improvement Opportunities">
          <ul className={LIST_CLASS}>
            {data.improvementOpportunities.slice(0, 3).map((item) => (
              <Row key={item.id} title={item.title} badge={item.difficulty}>
                <p>{item.description}</p>
              </Row>
            ))}
          </ul>
        </Block>
      )}

      {data.alerts.length > 0 && (
        <Block title={`Recent Alerts (${data.alerts.length})`}>
          <ul className={LIST_CLASS}>
            {data.alerts.slice(0, 3).map((alert) => (
              <Row key={alert.id} title={alert.title} badge={alert.severity}>
                <p>{alert.description}</p>
                <p>{new Date(alert.date).toLocaleDateString()}</p>
              </Row>
            ))}
          </ul>
        </Block>
      )}

      {data.recommendedActions.length > 0 && (
        <Block title="Recommended Actions">
          <ul className={`mt-2 list-disc space-y-1 pl-5 ${BODY_CLASS}`}>
            {data.recommendedActions.slice(0, 3).map((action) => (
              <li key={action}>{action}</li>
            ))}
          </ul>
        </Block>
      )}
    </>
  );
}

export default function AICreditInsights() {
  const { user } = useAuth();
  const userId = user?.id;
  const [data, setData] = useState<CreditInsights | null>(null);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(true);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setData(await fetchInsights());
    } catch {
      setData(null);
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (userId) void load();
  }, [userId, load]);

  if (failed) {
    return (
      <ErrorPanel
        message="We could not load insights about your accounts."
        onRetry={load}
      />
    );
  }
  if (!data) return <LoadingPanel label="Loading insights..." />;

  return (
    <section className={PANEL_CLASS}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className={HEADING_CLASS}>AI Credit Intelligence</h2>
          <p className={BODY_CLASS}>Your credit factors, measured</p>
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className={SECONDARY_BUTTON_CLASS}
        >
          {expanded ? "Collapse" : "Expand"}
        </button>
      </div>
      {expanded && <InsightDetails data={data} />}
    </section>
  );
}
