"use client";

import { useState, useEffect, useCallback } from "react";
import {
  PiggyBank,
  Play,
  Pause,
  Trash2,
  TrendingUp,
  ArrowRight,
  Target,
  DollarSign,
  RefreshCw,
  AlertTriangle,
} from "lucide-react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type {
  SavingsRule as ApiSavingsRule,
  SavingsRuleType,
  SavingsRuleStatus,
  SavingsRuleFrequency,
  SavingsSummary as ApiSavingsSummary,
} from "@/lib/financial/types/savings.types";

/** The page's per-rule view model, mapped from the API `SavingsRule`. */
interface SaveRule {
  id: string;
  name: string;
  type: SavingsRuleType;
  status: SavingsRuleStatus;
  description: string;
  totalSaved: number;
  transferCount: number;
  lastTriggered?: Date;
}

/** The page's summary-card view model, mapped from the API `SavingsSummary`. */
interface RuleSummary {
  totalRules: number;
  activeRules: number;
  totalSavedThisMonth: number;
  totalSavedAllTime: number;
  projectedMonthlySavings: number;
}

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
};

/** Frequency enum → human-readable phrase, used when describing fixed rules. */
const FREQUENCY_LABEL: Record<SavingsRuleFrequency, string> = {
  per_transaction: "per transaction",
  daily: "daily",
  weekly: "weekly",
  biweekly: "every two weeks",
  monthly: "monthly",
};

const getRuleIcon = (type: SavingsRuleType) => {
  switch (type) {
    case "round_up":
      return RefreshCw;
    case "percentage":
      return TrendingUp;
    case "fixed":
      return DollarSign;
    case "surplus":
      return ArrowRight;
    case "goal_based":
      return Target;
    default:
      return PiggyBank;
  }
};

const getRuleColor = (type: SavingsRuleType) => {
  switch (type) {
    case "round_up":
      return "bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400";
    case "percentage":
      return "bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400";
    case "fixed":
      return "bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400";
    case "surplus":
      return "bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400";
    case "goal_based":
      return "bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400";
    default:
      return "bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-300";
  }
};

/**
 * Human-readable description of a rule, computed entirely from the rule's real
 * `type`, `config`, and `frequency`. The API's `SavingsRule` carries no
 * description field, so rather than fabricate copy this restates the rule's
 * actual configuration in words (e.g. real `config.roundUpTo` → "Round up to
 * the nearest $1"). When a specific config value is absent it falls back to a
 * type-generic phrase — still factual about the rule kind, never inventing
 * per-rule numbers.
 */
const describeRule = (rule: ApiSavingsRule): string => {
  const c = rule.config;
  switch (rule.type) {
    case "round_up": {
      const multiplier = c.roundUpMultiplier ?? 1;
      if (c.roundUpTo) {
        return `Round up to the nearest $${c.roundUpTo}${
          multiplier > 1 ? ` (${multiplier}× multiplier)` : ""
        }`;
      }
      return "Round up purchases and save the difference";
    }
    case "percentage": {
      if (c.percentageOfIncome) {
        return `Save ${c.percentageOfIncome}% of income`;
      }
      if (c.percentageOfTransaction) {
        return `Save ${c.percentageOfTransaction}% of every transaction`;
      }
      return "Save a percentage automatically";
    }
    case "fixed": {
      if (c.fixedAmount) {
        return `Transfer ${formatCurrency(c.fixedAmount)} ${
          FREQUENCY_LABEL[rule.frequency]
        }`;
      }
      return "Transfer a fixed amount on a schedule";
    }
    case "surplus": {
      if (c.surplusPercentage && c.surplusThreshold) {
        return `Sweep ${c.surplusPercentage}% of your balance over ${formatCurrency(
          c.surplusThreshold,
        )}`;
      }
      return "Sweep surplus balance into savings";
    }
    case "goal_based": {
      if (c.targetAmount) {
        return `Contribute toward your ${formatCurrency(c.targetAmount)} goal`;
      }
      return "Contribute toward a savings goal";
    }
    default:
      return "Automated savings rule";
  }
};

/**
 * Map an API `SavingsRule` (GET /api/financial/savings?type=all → `data.rules`,
 * withAuth Bearer-authenticated) to the shape this page renders. Field
 * provenance verified against `src/lib/financial/types/savings.types.ts`:
 * - `id`/`name`/`type`/`status`/`totalSaved`/`transferCount` map 1:1 (real).
 * - `lastTriggered` ← `new Date(lastTriggeredAt)` (dates arrive as ISO strings
 *   over JSON; the field is optional, so a rule that never triggered has none).
 * - `description` ← `describeRule(api)`, derived from the rule's real
 *   type + config (the API models no description field).
 */
const mapApiRuleToSaveRule = (api: ApiSavingsRule): SaveRule => ({
  id: api.id,
  name: api.name,
  type: api.type,
  status: api.status,
  description: describeRule(api),
  totalSaved: api.totalSaved,
  transferCount: api.transferCount,
  lastTriggered: api.lastTriggeredAt
    ? new Date(api.lastTriggeredAt)
    : undefined,
});

/**
 * Map the API `SavingsSummary` plus the real rule list to the page's summary
 * cards. `totalRules` is the length of the returned rules array (`SavingsSummary`
 * has no such field); `totalSavedAllTime` ← `summary.totalSaved`; every other
 * value is a server-computed aggregate. When the summary is absent the values
 * fall back to what can be derived from the rules — never fabricated.
 */
const mapApiSummary = (
  summary: ApiSavingsSummary | undefined,
  rules: SaveRule[],
): RuleSummary => ({
  totalRules: rules.length,
  activeRules:
    summary?.activeRules ?? rules.filter((r) => r.status === "active").length,
  totalSavedThisMonth: summary?.totalSavedThisMonth ?? 0,
  totalSavedAllTime:
    summary?.totalSaved ?? rules.reduce((sum, r) => sum + r.totalSaved, 0),
  projectedMonthlySavings: summary?.projectedMonthlySavings ?? 0,
});

/** Shape of GET /api/financial/savings?type=all (fields optional as defensive parsing). */
interface SavingsApiResponse {
  success?: boolean;
  data?: {
    rules?: ApiSavingsRule[];
    summary?: ApiSavingsSummary;
  };
}

interface AutoSaveView {
  rules: SaveRule[];
  summary: RuleSummary;
}

/**
 * Session-guarded fetch of the user's auto-save rules and summary. Returns
 * `null` when the user is not signed in (so the caller can render an honest
 * sign-in prompt); throws on a non-ok response or network failure (no mock
 * fallback).
 */
async function fetchAutoSaveView(): Promise<AutoSaveView | null> {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) {
    return null;
  }

  const res = await fetch("/api/financial/savings?type=all", {
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (!res.ok) {
    throw new Error(`Failed to load auto-save rules (${res.status})`);
  }

  const body = (await res.json()) as SavingsApiResponse;
  const rules = (body.data?.rules ?? []).map(mapApiRuleToSaveRule);
  const summary = mapApiSummary(body.data?.summary, rules);
  return { rules, summary };
}

async function requestRule(
  ruleId: string,
  method: "PATCH" | "DELETE",
  body?: { action: "toggle" },
): Promise<void> {
  const {
    data: { session },
  } = await createClient().auth.getSession();
  if (!session) throw new Error("Not signed in");

  const res = await fetch(`/api/financial/savings/rules/${ruleId}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`Rule update failed (${res.status})`);
}

export default function AutoSavePage() {
  const [rules, setRules] = useState<SaveRule[]>([]);
  const [summary, setSummary] = useState<RuleSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(
    null,
  );

  const loadRules = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const view = await fetchAutoSaveView();
      if (!view) {
        setRules([]);
        setSummary(null);
        setError("Sign in to view your auto-save rules.");
        return;
      }
      setRules(view.rules);
      setSummary(view.summary);
    } catch (err) {
      setRules([]);
      setSummary(null);
      setError(
        err instanceof Error ? err.message : "Failed to load auto-save rules.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  /*
   * Both changes are written first and the list is re-read afterwards, so the
   * page never shows a paused or deleted rule the server did not accept.
   */
  const changeRule = async (
    rule: SaveRule,
    method: "PATCH" | "DELETE",
  ): Promise<void> => {
    setBusyRuleId(rule.id);
    setActionError(null);
    try {
      await requestRule(
        rule.id,
        method,
        method === "PATCH" ? { action: "toggle" } : undefined,
      );
      const view = await fetchAutoSaveView();
      if (view) {
        setRules(view.rules);
        setSummary(view.summary);
      }
    } catch {
      setActionError(
        `We could not ${method === "DELETE" ? "delete" : "change"} "${rule.name}". Check the list and try again.`,
      );
    } finally {
      setBusyRuleId(null);
      setConfirmingDeleteId(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-slate-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600 mx-auto mb-4" />
          <p role="status" className="text-gray-600 dark:text-slate-400">
            Loading your auto-save rules...
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm p-8 max-w-md w-full text-center">
          <div className="p-3 bg-red-100 dark:bg-red-900/30 rounded-full w-fit mx-auto mb-4">
            <AlertTriangle className="w-6 h-6 text-red-600 dark:text-red-400" />
          </div>
          <h1 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
            Couldn&apos;t load your auto-save rules
          </h1>
          <p role="alert" className="text-gray-600 dark:text-slate-400 mb-6">
            {error}
          </p>
          <button
            onClick={loadRules}
            className="px-4 py-2 bg-emerald-600 text-white rounded-lg font-medium hover:bg-emerald-700 transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  // Success path always sets summary; this guard narrows the type and is not
  // reachable in practice.
  if (!summary) {
    return null;
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900 py-8">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-8">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2 bg-emerald-100 dark:bg-emerald-900 rounded-lg">
                <PiggyBank className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
              </div>
              <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
                Auto-Save Rules
              </h1>
            </div>
            <p className="text-gray-600 dark:text-slate-400">
              Rules that work out how much to set aside. No money is moved for you.
            </p>
          </div>

        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm">
            <p className="text-sm text-gray-500 dark:text-slate-400">
              Total Saved
            </p>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">
              {formatCurrency(summary.totalSavedAllTime)}
            </p>
            <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
              Recorded to date
            </p>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm">
            <p className="text-sm text-gray-500 dark:text-slate-400">
              This Month
            </p>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">
              {formatCurrency(summary.totalSavedThisMonth)}
            </p>
            <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
              Saved so far
            </p>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm">
            <p className="text-sm text-gray-500 dark:text-slate-400">
              Active Rules
            </p>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">
              {summary.activeRules}/{summary.totalRules}
            </p>
            <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
              Not paused
            </p>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm">
            <p className="text-sm text-gray-500 dark:text-slate-400">
              Planned
            </p>
            <p className="text-2xl font-bold text-emerald-600">
              {formatCurrency(summary.projectedMonthlySavings)}
            </p>
            <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
              Per month, from active rules
            </p>
          </div>
        </div>

        {/* Rules List */}
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm">
          <div className="px-6 py-4 border-b border-gray-200 dark:border-slate-700">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
              Your Save Rules
            </h2>
          </div>

          {actionError && (
            <p
              role="alert"
              className="px-6 pt-4 text-sm text-red-700 dark:text-red-300"
            >
              {actionError}
            </p>
          )}

          {rules.length === 0 ? (
            <div className="p-12 text-center">
              <div className="p-3 bg-emerald-100 dark:bg-emerald-900/30 rounded-full w-fit mx-auto mb-4">
                <PiggyBank className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                No auto-save rules yet
              </h3>
              <p className="text-gray-600 dark:text-slate-400">
                Set a savings goal to plan how much to put aside each month.
              </p>
              <Link
                href="/financial/goals"
                className="mt-6 inline-flex rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white hover:bg-emerald-700"
              >
                Set a savings goal
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-gray-700">
              {rules.map((rule) => {
                const Icon = getRuleIcon(rule.type);
                return (
                  <div
                    key={rule.id}
                    className="p-6 hover:bg-gray-50 dark:hover:bg-slate-700/30 transition-colors"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-start gap-4">
                        <div
                          className={`p-3 rounded-lg ${getRuleColor(rule.type)}`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="font-semibold text-gray-900 dark:text-white">
                              {rule.name}
                            </h3>
                            <span
                              className={`px-2 py-0.5 rounded-full text-xs font-medium ${rule.status === "active" ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-400"}`}
                            >
                              {rule.status.charAt(0).toUpperCase() +
                                rule.status.slice(1)}
                            </span>
                          </div>
                          <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
                            {rule.description}
                          </p>
                          <div className="flex items-center gap-4 mt-2 text-sm">
                            <span className="text-emerald-600 font-medium">
                              {formatCurrency(rule.totalSaved)} saved
                            </span>
                            <span className="text-gray-400 dark:text-slate-500">
                              •
                            </span>
                            <span className="text-gray-500 dark:text-slate-400">
                              {rule.transferCount} transfers
                            </span>
                            {rule.lastTriggered && (
                              <>
                                <span className="text-gray-400 dark:text-slate-500">
                                  •
                                </span>
                                <span className="text-gray-500 dark:text-slate-400">
                                  Last:{" "}
                                  {rule.lastTriggered.toLocaleDateString()}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => void changeRule(rule, "PATCH")}
                          disabled={busyRuleId !== null}
                          aria-label={`${rule.status === "active" ? "Pause" : "Resume"} ${rule.name}`}
                          className={`p-2 rounded-lg transition-colors ${rule.status === "active" ? "bg-amber-100 text-amber-600 hover:bg-amber-200" : "bg-green-100 text-green-600 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-400"}`}
                          title={
                            rule.status === "active"
                              ? "Pause rule"
                              : "Resume rule"
                          }
                        >
                          {rule.status === "active" ? (
                            <Pause className="w-4 h-4" />
                          ) : (
                            <Play className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          onClick={() => setConfirmingDeleteId(rule.id)}
                          disabled={busyRuleId !== null}
                          className="p-2 bg-red-100 text-red-600 rounded-lg hover:bg-red-200 dark:bg-red-900/30 dark:text-red-400"
                          title="Delete rule"
                          aria-label={`Delete ${rule.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {confirmingDeleteId === rule.id && (
                      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-gray-50 p-3 dark:bg-slate-700">
                        <p className="text-sm text-gray-900 dark:text-white">
                          Delete this rule? This cannot be undone.
                        </p>
                        <button
                          onClick={() => void changeRule(rule, "DELETE")}
                          disabled={busyRuleId !== null}
                          className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700"
                        >
                          Yes, delete
                        </button>
                        <button
                          onClick={() => setConfirmingDeleteId(null)}
                          className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 dark:border-slate-600 dark:text-slate-300"
                        >
                          Keep it
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
