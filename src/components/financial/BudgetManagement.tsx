"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { Modal, ConfirmDialog, useToast } from "@/components/ui";
import {
  BUDGET_CATEGORIES,
  CATEGORY_DISPLAY_NAMES,
  type Budget,
  type BudgetCategoryValue,
  type BudgetPeriod,
} from "@/lib/financial/types/budget.types";

const PERIODS: BudgetPeriod[] = [
  "weekly",
  "biweekly",
  "monthly",
  "quarterly",
  "yearly",
];
const PERIOD_LABELS: Record<BudgetPeriod, string> = {
  weekly: "Weekly",
  biweekly: "Every two weeks",
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
};
const categories = Object.values(BUDGET_CATEGORIES);
type BudgetView = Pick<
  Budget,
  | "id"
  | "name"
  | "category"
  | "budgetedAmount"
  | "spentAmount"
  | "period"
  | "rolloverEnabled"
  | "rolloverAmount"
  | "alertThreshold"
  | "isActive"
>;
type FormValues = {
  category: BudgetCategoryValue;
  amount: string;
  period: BudgetPeriod;
  alertThreshold: string;
  rolloverEnabled: boolean;
};
const initialForm = (period: BudgetPeriod): FormValues => ({
  category: "groceries",
  amount: "",
  period,
  alertThreshold: "80",
  rolloverEnabled: false,
});
const money = (value: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    value,
  );
const cents = (value: number) => Math.round(value * 100);
const availableCents = (budget: BudgetView) =>
  cents(budget.budgetedAmount) +
  (budget.rolloverEnabled ? cents(budget.rolloverAmount) : 0);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isAmount = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  Number.isSafeInteger(cents(value));

function parseBudgets(value: unknown): BudgetView[] {
  if (!isRecord(value) || value.success !== true || !Array.isArray(value.data))
    throw new Error("The budget response could not be read. Please try again.");
  const ids = new Set<string>();
  return value.data.map((item: unknown) => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      !item.id ||
      ids.has(item.id) ||
      typeof item.name !== "string" ||
      !categories.includes(item.category as BudgetCategoryValue) ||
      !isAmount(item.budgetedAmount) ||
      item.budgetedAmount <= 0 ||
      !isAmount(item.spentAmount) ||
      !isAmount(item.rolloverAmount) ||
      !PERIODS.includes(item.period as BudgetPeriod) ||
      typeof item.rolloverEnabled !== "boolean" ||
      typeof item.isActive !== "boolean" ||
      typeof item.alertThreshold !== "number" ||
      !Number.isFinite(item.alertThreshold) ||
      item.alertThreshold < 0 ||
      item.alertThreshold > 100
    ) {
      throw new Error(
        "The budget response could not be read. Please try again.",
      );
    }
    ids.add(item.id);
    return item as BudgetView;
  });
}

async function readResponse(response: Response): Promise<unknown> {
  if (response.status === 403)
    throw new Error("Your account does not include this budget feature.");
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new Error(
      "The server returned an unreadable response. Please try again.",
    );
  }
  if (!response.ok || !isRecord(result) || result.success !== true) {
    throw new Error(
      isRecord(result) && typeof result.error === "string"
        ? result.error
        : "The request failed. Please try again.",
    );
  }
  return result;
}

export default function BudgetManagement() {
  const { user, loading } = useAuth();
  if (loading) return <BudgetLoading />;
  if (!user) return <p role="status">Please sign in to manage your budgets.</p>;
  return <AuthenticatedBudgets key={user.id} />;
}

function AuthenticatedBudgets() {
  const toast = useToast();
  const [budgets, setBudgets] = useState<BudgetView[]>([]);
  const [period, setPeriod] = useState<BudgetPeriod>("monthly");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState<FormValues>(initialForm("monthly"));
  const [editor, setEditor] = useState<"create" | BudgetView | null>(null);
  const [deleting, setDeleting] = useState<BudgetView | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const lifetime = useRef<AbortController | null>(null);
  const readController = useRef<AbortController | null>(null);
  const pendingWrite = useRef(false);

  const refresh = useCallback(async () => {
    readController.current?.abort();
    const controller = new AbortController();
    readController.current = controller;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/financial/budgets?activeOnly=true", {
        signal: controller.signal,
        cache: "no-store",
      });
      const next = parseBudgets(await readResponse(response));
      if (!controller.signal.aborted)
        setBudgets(next.filter((budget) => budget.isActive));
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(
          cause instanceof Error ? cause.message : "Unable to load budgets.",
        );
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    lifetime.current = new AbortController();
    void refresh();
    return () => {
      lifetime.current?.abort();
      readController.current?.abort();
    };
  }, [refresh]);

  const mutate = async (
    url: string,
    method: string,
    body?: Record<string, unknown>,
  ) => {
    if (
      pendingWrite.current ||
      !lifetime.current ||
      lifetime.current.signal.aborted
    )
      return;
    pendingWrite.current = true;
    setSubmitting(true);
    setFormError(null);
    const signal = lifetime.current.signal;
    try {
      await readResponse(
        await fetch(url, {
          method,
          signal,
          headers: { "Content-Type": "application/json" },
          ...(body ? { body: JSON.stringify(body) } : {}),
        }),
      );
      if (signal.aborted) return;
      if (body && PERIODS.includes(body.period as BudgetPeriod)) {
        setPeriod(body.period as BudgetPeriod);
      }
      setEditor(null);
      setDeleting(null);
      toast.success(method === "DELETE" ? "Budget deleted" : "Budget saved");
      await refresh();
    } catch (cause) {
      if (!signal.aborted) {
        const message =
          cause instanceof Error
            ? cause.message
            : "Unable to save your changes.";
        setFormError(message);
        toast.error(message);
      }
    } finally {
      if (!signal.aborted) {
        pendingWrite.current = false;
        setSubmitting(false);
      }
    }
  };

  const save = () => {
    const amount = Number(form.amount);
    const threshold = Number(form.alertThreshold);
    if (
      !form.amount.trim() ||
      !isAmount(amount) ||
      amount <= 0 ||
      Math.abs(amount * 100 - cents(amount)) > 0.000001
    ) {
      setFormError(
        "Enter a positive amount with no more than two decimal places.",
      );
      return;
    }
    if (
      !form.alertThreshold.trim() ||
      !Number.isFinite(threshold) ||
      threshold < 0 ||
      threshold > 100
    ) {
      setFormError("Enter an alert threshold between 0 and 100.");
      return;
    }
    if (!editor) return;
    const fields = {
      budgetedAmount: amount,
      period: form.period,
      alertThreshold: threshold,
      rolloverEnabled: form.rolloverEnabled,
    };
    if (editor === "create") {
      void mutate("/api/financial/budgets", "POST", {
        ...fields,
        category: form.category,
        name: CATEGORY_DISPLAY_NAMES[form.category],
      });
    } else void mutate(`/api/financial/budgets/${editor.id}`, "PATCH", fields);
  };

  const openEditor = (budget?: BudgetView) => {
    setFormError(null);
    setForm(
      budget
        ? {
            category: budget.category,
            amount: String(budget.budgetedAmount),
            period: budget.period,
            alertThreshold: String(budget.alertThreshold),
            rolloverEnabled: budget.rolloverEnabled,
          }
        : initialForm(period),
    );
    setEditor(budget ?? "create");
  };
  const closeEditor = () => {
    if (!pendingWrite.current) setEditor(null);
  };
  const visible = budgets.filter((budget) => budget.period === period);
  const totalAvailable = visible.reduce(
    (sum, budget) => sum + availableCents(budget),
    0,
  );
  const totalSpent = visible.reduce(
    (sum, budget) => sum + cents(budget.spentAmount),
    0,
  );
  const overCount = visible.filter(
    (budget) => cents(budget.spentAmount) > availableCents(budget),
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <label htmlFor="budget-period-filter" className="mr-3 font-medium">
            Budget period
          </label>
          <select
            id="budget-period-filter"
            value={period}
            onChange={(event) => setPeriod(event.target.value as BudgetPeriod)}
            className="rounded-lg border bg-white p-2 text-gray-900 dark:bg-slate-800 dark:text-white"
          >
            {PERIODS.map((value) => (
              <option key={value} value={value}>
                {PERIOD_LABELS[value]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-3">
          <a
            href="/api/financial/export?type=budgets&format=csv"
            className="rounded-lg border px-4 py-2"
          >
            Export budgets
          </a>
          <button
            type="button"
            onClick={() => openEditor()}
            className="rounded-lg bg-blue-600 px-4 py-2 text-white"
          >
            Create Budget
          </button>
        </div>
      </div>
      {loading ? (
        <BudgetLoading />
      ) : error ? (
        <div role="alert" className="rounded-lg border border-red-300 p-4">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="mt-2 underline"
          >
            Try Again
          </button>
        </div>
      ) : (
        <>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Active {PERIOD_LABELS[period].toLowerCase()} budgets. Available
            funds include enabled rollover balances.
          </p>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <SummaryCard
              label="Total Available"
              value={money(totalAvailable / 100)}
            />
            <SummaryCard label="Total Spent" value={money(totalSpent / 100)} />
            <SummaryCard
              label="Remaining"
              value={money((totalAvailable - totalSpent) / 100)}
            />
            <SummaryCard
              label="Over Budget"
              value={`${overCount} of ${visible.length}`}
            />
          </div>
          <h2 className="text-xl font-semibold">Your Budgets</h2>
          {!visible.length ? (
            <div className="rounded-xl border p-8 text-center">
              <p>No {PERIOD_LABELS[period].toLowerCase()} budgets yet.</p>
              <button
                type="button"
                onClick={() => openEditor()}
                className="mt-4 text-blue-600 underline"
              >
                Create Your First Budget
              </button>
            </div>
          ) : (
            <ul className="space-y-4">
              {visible.map((budget) => {
                const available = availableCents(budget);
                const spent = cents(budget.spentAmount);
                const percent =
                  available > 0
                    ? Math.max(0, Math.min(100, (spent / available) * 100))
                    : spent > 0
                      ? 100
                      : 0;
                const ratio =
                  available > 0
                    ? (spent / available) * 100
                    : spent > 0
                      ? 100
                      : 0;
                const color =
                  spent > available
                    ? "bg-red-600"
                    : ratio >= budget.alertThreshold
                      ? "bg-amber-500"
                      : "bg-blue-600";
                return (
                  <li
                    key={budget.id}
                    className="rounded-xl border bg-white p-5 dark:bg-slate-800"
                  >
                    <div className="flex flex-wrap justify-between gap-3">
                      <div>
                        <h3 className="font-semibold">{budget.name}</h3>
                        <p className="text-sm text-gray-600 dark:text-gray-300">
                          {CATEGORY_DISPLAY_NAMES[budget.category]} ·{" "}
                          {PERIOD_LABELS[budget.period]}
                        </p>
                      </div>
                      <div className="flex gap-3">
                        <button
                          type="button"
                          aria-label={`Edit ${budget.name}`}
                          onClick={() => openEditor(budget)}
                          className="text-blue-600 underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${budget.name}`}
                          onClick={() => {
                            setFormError(null);
                            setDeleting(budget);
                          }}
                          className="text-red-600 underline"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`${budget.name} spending`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(percent)}
                      aria-valuetext={`${money(budget.spentAmount)} spent of ${money(available / 100)}`}
                      className="my-4 h-2 overflow-hidden rounded bg-gray-200 dark:bg-slate-700"
                    >
                      <div
                        className={`h-full ${color}`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 text-sm">
                      <span>
                        {money(budget.spentAmount)} spent of{" "}
                        {money(available / 100)}
                      </span>
                      <span>
                        {money(Math.abs(available - spent) / 100)}{" "}
                        {available >= spent ? "left" : "over budget"}
                      </span>
                    </div>
                    {budget.rolloverEnabled && budget.rolloverAmount !== 0 && (
                      <p className="mt-2 text-sm">
                        Includes {money(budget.rolloverAmount)} rollover
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      <Modal
        isOpen={editor !== null}
        onClose={closeEditor}
        title={editor === "create" ? "Create Budget" : "Edit Budget"}
        size="md"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
          className="space-y-4"
        >
          {formError && (
            <p role="alert" className="text-red-600">
              {formError}
            </p>
          )}
          <div>
            <label htmlFor="budget-category" className="mb-1 block">
              Category
            </label>
            <select
              id="budget-category"
              value={form.category}
              disabled={editor !== "create" || submitting}
              onChange={(event) =>
                setForm({
                  ...form,
                  category: event.target.value as BudgetCategoryValue,
                })
              }
              className="w-full rounded border bg-white p-2 text-gray-900 dark:bg-slate-800 dark:text-white"
            >
              {categories.map((category) => (
                <option key={category} value={category}>
                  {CATEGORY_DISPLAY_NAMES[category]}
                </option>
              ))}
            </select>
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Budgets are named after their category.
          </p>
          <div>
            <label htmlFor="budget-amount" className="mb-1 block">
              Budget amount ($)
            </label>
            <input
              id="budget-amount"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              required
              disabled={submitting}
              value={form.amount}
              onChange={(event) =>
                setForm({ ...form, amount: event.target.value })
              }
              className="w-full rounded border bg-transparent p-2"
            />
          </div>
          <div>
            <label htmlFor="budget-form-period" className="mb-1 block">
              Period
            </label>
            <select
              id="budget-form-period"
              value={form.period}
              disabled={submitting}
              onChange={(event) =>
                setForm({ ...form, period: event.target.value as BudgetPeriod })
              }
              className="w-full rounded border bg-white p-2 text-gray-900 dark:bg-slate-800 dark:text-white"
            >
              {PERIODS.map((value) => (
                <option key={value} value={value}>
                  {PERIOD_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="budget-alert" className="mb-1 block">
              Alert threshold (%)
            </label>
            <input
              id="budget-alert"
              type="number"
              min="0"
              max="100"
              step="any"
              required
              disabled={submitting}
              value={form.alertThreshold}
              onChange={(event) =>
                setForm({ ...form, alertThreshold: event.target.value })
              }
              className="w-full rounded border bg-transparent p-2"
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              id="budget-rollover"
              type="checkbox"
              checked={form.rolloverEnabled}
              disabled={submitting}
              onChange={(event) =>
                setForm({ ...form, rolloverEnabled: event.target.checked })
              }
            />
            <label htmlFor="budget-rollover">Roll over unused funds</label>
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={closeEditor}
              disabled={submitting}
              className="rounded border px-4 py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded bg-blue-600 px-4 py-2 text-white"
            >
              {submitting ? "Saving…" : "Save Budget"}
            </button>
          </div>
        </form>
      </Modal>
      {deleting && formError && (
        <p role="alert" className="text-red-600">
          {formError}
        </p>
      )}
      <ConfirmDialog
        isOpen={deleting !== null}
        onClose={() => {
          if (!pendingWrite.current) setDeleting(null);
        }}
        onConfirm={() => {
          if (deleting)
            void mutate(`/api/financial/budgets/${deleting.id}`, "DELETE");
        }}
        title="Delete Budget"
        message={`Delete ${deleting?.name ?? "this budget"}? This cannot be undone.`}
        confirmText="Delete"
        variant="danger"
        isLoading={submitting}
      />
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-white p-4 dark:bg-slate-800">
      <p className="text-sm text-gray-600 dark:text-gray-300">{label}</p>
      <p className="mt-2 text-2xl font-semibold">{value}</p>
    </div>
  );
}
function BudgetLoading() {
  return (
    <div
      role="status"
      aria-label="Loading budgets"
      className="animate-pulse space-y-4"
    >
      <span className="sr-only">Loading budgets…</span>
      {[0, 1, 2].map((value) => (
        <div
          key={value}
          className="h-24 rounded-xl bg-gray-200 dark:bg-slate-700"
        />
      ))}
    </div>
  );
}
