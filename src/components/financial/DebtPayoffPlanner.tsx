"use client";

/**
 * Debt Payoff Planner
 *
 * Every figure comes from GET /api/financial/debt, which simulates paying down
 * the debts this person entered. The debt-to-income insight in that response is
 * not shown: the route computes it against a fixed $5,000 income, not theirs.
 */

import { useCallback, useEffect, useState } from "react";
import AreaChartComponent from "@/components/charts/AreaChart";
import { CHART_COLORS } from "@/lib/design-tokens/chart-colors";
import type {
  Debt,
  DebtPayoffResponse,
  DebtType,
  PayoffPlan,
  PayoffStrategy,
} from "@/lib/financial/types/debt-payoff.types";
import { AddDebtForm, DEBT_TYPE_LABELS } from "./AddDebtForm";
import { StatTile } from "./AccountRows";
import {
  ACTION_CLASS,
  EmptyPanel,
  LoadError,
  LoadingPanel,
  formatUsd,
} from "./LoadStates";
import { fetchJson, useLoad } from "./useLoad";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "debts", label: "My Debts" },
  { id: "strategies", label: "Strategies" },
  { id: "timeline", label: "Timeline" },
  { id: "milestones", label: "Milestones" },
] as const;
type TabType = (typeof TABS)[number]["id"];

const COMPARED_STRATEGIES = ["avalanche", "snowball", "hybrid"] as const;

const STRATEGY_INFO: Record<
  PayoffStrategy,
  { name: string; description: string }
> = {
  avalanche: { name: "Avalanche", description: "Highest interest rate first" },
  snowball: { name: "Snowball", description: "Smallest balance first" },
  hybrid: {
    name: "Hybrid",
    description: "Weighs interest rate and balance together",
  },
  ai_optimized: { name: "Optimized", description: "" },
};

/** The server stops simulating here, so a plan this long never finished. */
const SIMULATION_LIMIT_MONTHS = 360;
const EXTRA_PAYMENT_DELAY_MS = 300;
const INCOME_ASSUMPTION_INSIGHT = "High Debt-to-Income";

const CARD = "bg-white dark:bg-slate-800 rounded-xl shadow p-6";
const HEADING = "text-lg font-semibold text-gray-900 dark:text-white";
const ROW =
  "p-4 bg-gray-50 dark:bg-slate-700 rounded-lg text-gray-900 dark:text-white";
const MUTED = "text-sm text-gray-600 dark:text-slate-300";

function formatMonth(date: Date | string): string {
  return new Date(date).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
}

function isPaidOff(plan: PayoffPlan): boolean {
  return plan.totalMonths < SIMULATION_LIMIT_MONTHS;
}

function savingsTile(plan: PayoffPlan): { value: string; note: string } {
  const minimumOnlyMonths = plan.totalMonths + plan.monthsSaved;
  if (!isPaidOff(plan)) {
    return { value: "Not available", note: "This plan does not finish" };
  }
  if (minimumOnlyMonths >= SIMULATION_LIMIT_MONTHS) {
    return {
      value: "Not available",
      note: "Minimum payments alone take over 30 years",
    };
  }
  return {
    value: formatUsd(Math.max(0, plan.interestSaved)),
    note: `${Math.max(0, plan.monthsSaved)} months sooner than minimum payments`,
  };
}

function PlanSummary({
  data,
  plan,
  extraPayment,
}: {
  data: DebtPayoffResponse;
  plan: PayoffPlan;
  extraPayment: number;
}) {
  const savings = savingsTile(plan);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <StatTile
        label="Total Debt"
        value={formatUsd(data.overview.totalDebt)}
        note={`${data.overview.debtCount} ${data.overview.debtCount === 1 ? "debt" : "debts"}`}
      />
      <StatTile
        label="Monthly Payments"
        value={formatUsd(data.overview.totalMinimumPayments + extraPayment)}
        note={
          extraPayment > 0
            ? `Includes ${formatUsd(extraPayment)} extra`
            : "Minimum only"
        }
      />
      <StatTile
        label="Payoff Date"
        value={isPaidOff(plan) ? formatMonth(plan.payoffDate) : "Over 30 years"}
        note={
          isPaidOff(plan)
            ? `${plan.totalMonths} months at this pace`
            : "Payments barely cover the interest"
        }
      />
      <StatTile
        label="Interest Saved"
        value={savings.value}
        note={savings.note}
      />
    </div>
  );
}

function OverviewTab({
  data,
  plan,
}: {
  data: DebtPayoffResponse;
  plan: PayoffPlan;
}) {
  const insights = data.insights.filter(
    (insight) => insight.title !== INCOME_ASSUMPTION_INSIGHT,
  );
  return (
    <div className="space-y-6">
      {insights.map((insight) => (
        <div key={insight.title} className={ROW}>
          <h2 className="font-medium">{insight.title}</h2>
          <p className={`${MUTED} mt-1`}>{insight.description}</p>
        </div>
      ))}
      <section>
        <h2 className={`${HEADING} mb-4`}>Balance over time</h2>
        <AreaChartComponent
          data={plan.timeline.map((entry) => ({
            label: `Month ${entry.month}`,
            balance: entry.totalBalance,
          }))}
          areas={[
            {
              dataKey: "balance",
              name: "Remaining Balance",
              color: CHART_COLORS.red,
            },
          ]}
          height={256}
          currency
          xAxisKey="label"
        />
      </section>
      <section>
        <h2 className={`${HEADING} mb-4`}>Debt by type</h2>
        <ul className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {Object.entries(data.overview.debtsByType).map(([type, amount]) => (
            <li key={type} className={ROW}>
              <p className={MUTED}>{DEBT_TYPE_LABELS[type as DebtType]}</p>
              <p className="font-semibold">{formatUsd(amount ?? 0)}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function DebtProgress({ debt }: { debt: Debt }) {
  const paid = debt.originalBalance - debt.balance;
  if (debt.originalBalance <= 0 || paid <= 0) return null;
  const percent = Math.min(100, (paid / debt.originalBalance) * 100);
  return (
    <div className="mt-3">
      <p className={MUTED}>
        {formatUsd(paid)} paid, {percent.toFixed(0)}% of the starting balance
      </p>
      <div
        className="mt-1 h-2 bg-gray-200 dark:bg-slate-600 rounded-full overflow-hidden"
        aria-hidden="true"
      >
        <div className="h-full bg-green-500" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function DebtsTab({ debts, onAdd }: { debts: Debt[]; onAdd: () => void }) {
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className={HEADING}>What you owe</h2>
        <button
          type="button"
          onClick={onAdd}
          data-testid="add-debt-button"
          className={ACTION_CLASS}
        >
          Add debt
        </button>
      </div>
      {debts.map((debt) => (
        <div key={debt.id} className={ROW}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="font-semibold">{debt.name}</h3>
              <p className={MUTED}>
                {DEBT_TYPE_LABELS[debt.type]}, {debt.interestRate}% APR
              </p>
            </div>
            <div className="text-right">
              <p className="text-xl font-bold">{formatUsd(debt.balance)}</p>
              <p className={MUTED}>
                Minimum {formatUsd(debt.minimumPayment)}/mo
              </p>
            </div>
          </div>
          <DebtProgress debt={debt} />
        </div>
      ))}
    </div>
  );
}

function StrategiesTab({
  comparison,
  selected,
  onSelect,
}: {
  comparison: NonNullable<DebtPayoffResponse["comparison"]>;
  selected: PayoffStrategy;
  onSelect: (strategy: PayoffStrategy) => void;
}) {
  return (
    <div className="space-y-6">
      <h2 className={HEADING}>Compare Payoff Strategies</h2>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {COMPARED_STRATEGIES.map((strategy) => {
          const plan = comparison[strategy];
          const isSelected = selected === strategy;
          return (
            <button
              key={strategy}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelect(strategy)}
              className={`p-4 rounded-xl border-2 text-left text-gray-900 dark:text-white ${isSelected ? "border-emerald-600" : "border-gray-200 dark:border-slate-600"}`}
            >
              <span className="block font-semibold">
                {STRATEGY_INFO[strategy].name}
                {comparison.recommendation === strategy && " (suggested)"}
              </span>
              <span className={`${MUTED} block mb-3`}>
                {STRATEGY_INFO[strategy].description}
              </span>
              <span className="block text-sm">
                Paid off:{" "}
                {isPaidOff(plan) ? formatMonth(plan.payoffDate) : "over 30 years"}
              </span>
              <span className="block text-sm">
                Total interest: {formatUsd(plan.totalInterestPaid)}
              </span>
            </button>
          );
        })}
      </div>
      <p className={MUTED}>{comparison.recommendationReason}</p>
    </div>
  );
}

function TimelineTab({ plan }: { plan: PayoffPlan }) {
  return (
    <div className="space-y-4">
      <h2 className={HEADING}>
        Payoff Order ({STRATEGY_INFO[plan.strategy].name})
      </h2>
      {plan.debtOrder.length === 0 && (
        <p className={MUTED}>
          No debt is paid off within 30 years at this payment.
        </p>
      )}
      <ol className="space-y-4">
        {plan.debtOrder.map((debt, index) => (
          <li
            key={debt.debtId}
            className={`${ROW} flex items-center justify-between gap-4`}
          >
            <div>
              <p className="font-medium">
                {index + 1}. {debt.debtName}
              </p>
              <p className={MUTED}>
                {formatUsd(debt.balance)} at {debt.interestRate}% APR
              </p>
            </div>
            <div className="text-right">
              <p className="font-medium">{formatMonth(debt.payoffDate)}</p>
              <p className={MUTED}>Month {debt.payoffMonth}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function MilestonesTab({ data }: { data: DebtPayoffResponse }) {
  return (
    <div className="space-y-4">
      <h2 className={HEADING}>Payoff Milestones</h2>
      <ul className="space-y-3">
        {data.milestones.map((milestone) => (
          <li key={milestone.id} className={ROW}>
            <p className="font-medium">{milestone.description}</p>
            <p className={MUTED}>
              Projected {formatMonth(milestone.projectedDate)}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function DebtPayoffPlanner() {
  const [activeTab, setActiveTab] = useState<TabType>("overview");
  const [strategy, setStrategy] = useState<PayoffStrategy>("avalanche");
  const [extraDraft, setExtraDraft] = useState(0);
  const [extraPayment, setExtraPayment] = useState(0);
  const [adding, setAdding] = useState(false);

  // Dragging the slider fires a change per step; ask once it settles.
  useEffect(() => {
    const timer = setTimeout(
      () => setExtraPayment(extraDraft),
      EXTRA_PAYMENT_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [extraDraft]);

  const load = useCallback(async () => {
    const params = new URLSearchParams({
      strategy,
      extraPayment: String(extraPayment),
      compare: "true",
    });
    const body = await fetchJson<{ data: DebtPayoffResponse }>(
      `/api/financial/debt?${params}`,
    );
    return body.data;
  }, [strategy, extraPayment]);
  const { data, loading, failed, reload } = useLoad(load);

  const handleSaved = () => {
    setAdding(false);
    void reload();
  };

  if (failed) {
    return (
      <LoadError
        message="Your debts could not be loaded."
        onRetry={() => void reload()}
      />
    );
  }
  if (!data) return <LoadingPanel label="Loading your debts" />;

  const form = adding && (
    <AddDebtForm onSaved={handleSaved} onCancel={() => setAdding(false)} />
  );
  const plan = data.currentPlan;

  if (data.overview.debtCount === 0 || !plan) {
    return (
      form || (
        <EmptyPanel title="No debts added yet">
          <p className="text-gray-600 dark:text-slate-300 mb-4">
            Add a balance, its interest rate and its minimum payment to see how
            long it takes to pay off.
          </p>
          <button
            type="button"
            onClick={() => setAdding(true)}
            data-testid="add-debt-button"
            className={ACTION_CLASS}
          >
            Add debt
          </button>
        </EmptyPanel>
      )
    );
  }

  return (
    <div className="space-y-6" aria-busy={loading}>
      <PlanSummary data={data} plan={plan} extraPayment={extraPayment} />
      <p className={MUTED}>
        Dates and interest are calculated from the balances, rates and minimum
        payments you entered, assuming no new charges.
      </p>

      <div className={CARD}>
        <div className="flex items-center justify-between mb-4">
          <label htmlFor="extra-payment-slider" className={HEADING}>
            Extra Monthly Payment
          </label>
          <span className="text-2xl font-bold text-gray-900 dark:text-white">
            {formatUsd(extraDraft)}
          </span>
        </div>
        <input
          id="extra-payment-slider"
          type="range"
          min="0"
          max="1000"
          step="50"
          value={extraDraft}
          onChange={(event) => setExtraDraft(Number(event.target.value))}
          className="w-full accent-emerald-600"
        />
      </div>

      {form}

      <div className="bg-white dark:bg-slate-800 rounded-xl shadow">
        <div
          role="group"
          aria-label="Debt plan sections"
          className="flex flex-wrap border-b border-gray-200 dark:border-slate-700"
        >
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              data-testid={`debt-tab-${tab.id}`}
              className={`px-6 py-4 text-sm font-medium border-b-2 ${activeTab === tab.id ? "border-emerald-600 text-emerald-700 dark:text-emerald-300" : "border-transparent text-gray-600 dark:text-slate-300"}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="p-6">
          {activeTab === "overview" && <OverviewTab data={data} plan={plan} />}
          {activeTab === "debts" && (
            <DebtsTab debts={data.debts} onAdd={() => setAdding(true)} />
          )}
          {activeTab === "strategies" && data.comparison && (
            <StrategiesTab
              comparison={data.comparison}
              selected={strategy}
              onSelect={setStrategy}
            />
          )}
          {activeTab === "timeline" && <TimelineTab plan={plan} />}
          {activeTab === "milestones" &&
            (isPaidOff(plan) ? (
              <MilestonesTab data={data} />
            ) : (
              <p className={MUTED}>
                Milestones need a plan that finishes within 30 years. Try a
                higher extra payment.
              </p>
            ))}
        </div>
      </div>
    </div>
  );
}
