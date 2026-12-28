"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  PlusIcon,
  PencilIcon,
  TrashIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  XMarkIcon,
  ArrowPathIcon,
} from "@heroicons/react/24/outline";
import { LoadError } from "@/components/financial/LoadStates";
import { EmptyState } from "@/components/ui/EmptyState";
import { PullToRefresh } from "@/components/ui/PullToRefresh";

// ============================================================================
// Types
// ============================================================================

type ConditionType =
  | "merchant_contains"
  | "merchant_equals"
  | "amount_equals"
  | "amount_greater_than"
  | "amount_less_than"
  | "category_equals";
type ActionType =
  | "set_category"
  | "add_tag"
  | "mark_tax_deductible"
  | "rename_merchant";

interface RuleCondition {
  type: ConditionType;
  value: string | number;
}

interface RuleAction {
  type: ActionType;
  value: string | number | boolean;
}

interface TransactionRule {
  id: string;
  name: string;
  description?: string;
  conditions: RuleCondition[];
  conditionLogic: "AND" | "OR";
  actions: RuleAction[];
  isActive: boolean;
  priority: number;
}


const categories = [
  "Food & Dining",
  "Shopping",
  "Transportation",
  "Entertainment",
  "Bills & Utilities",
  "Health & Fitness",
  "Travel",
  "Income",
  "Transfer",
  "Uncategorized",
];

const conditionLabels: Record<ConditionType, string> = {
  merchant_contains: "Merchant contains",
  merchant_equals: "Merchant equals",
  amount_equals: "Amount equals",
  amount_greater_than: "Amount greater than",
  amount_less_than: "Amount less than",
  category_equals: "Category equals",
};

const actionLabels: Record<ActionType, string> = {
  set_category: "Set category to",
  add_tag: "Add tag",
  mark_tax_deductible: "Mark as tax deductible",
  rename_merchant: "Rename merchant to",
};

/*
 * A select with no matching value still displays its first option, so an empty
 * default would show one choice and save another.
 */
function defaultConditionValue(type: ConditionType): string | number {
  if (type === "category_equals") return categories[0];
  return type.startsWith("amount") ? 0 : "";
}

function defaultActionValue(type: ActionType): string | boolean {
  if (type === "set_category") return categories[0];
  return type === "mark_tax_deductible" ? true : "";
}

// ============================================================================
// Helper Components
// ============================================================================

function ConditionBadge({ condition }: { condition: RuleCondition }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-1 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 rounded text-xs">
      <span className="font-medium">{conditionLabels[condition.type]}</span>
      <span className="text-blue-500">"{condition.value}"</span>
    </span>
  );
}

function ActionBadge({ action }: { action: RuleAction }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 rounded text-xs">
      <span className="font-medium">{actionLabels[action.type]}</span>
      <span className="text-emerald-500">
        {typeof action.value === "boolean"
          ? action.value
            ? "Yes"
            : "No"
          : `"${action.value}"`}
      </span>
    </span>
  );
}

function RuleCard({
  rule,
  onEdit,
  onDelete,
  onToggle,
  onMoveUp,
  onMoveDown,
  isFirst,
  isLast,
}: {
  rule: TransactionRule;
  onEdit: () => void;
  onDelete: () => void;
  onToggle: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  isFirst: boolean;
  isLast: boolean;
}) {
  return (
    <div
      className={`bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 ${!rule.isActive ? "opacity-60" : ""}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-2">
            <button
              type="button"
              onClick={onToggle}
              aria-pressed={rule.isActive}
              aria-label={`${rule.name} is ${rule.isActive ? "on" : "off"}`}
              className={`w-10 h-6 rounded-full transition-colors relative ${rule.isActive ? "bg-emerald-500" : "bg-gray-300 dark:bg-slate-600"}`}
            >
              <span
                className={`absolute top-1 w-4 h-4 bg-white dark:bg-slate-800 rounded-full transition-transform ${rule.isActive ? "left-5" : "left-1"}`}
              />
            </button>
            <h2 className="font-semibold text-gray-900 dark:text-white">
              {rule.name}
            </h2>
          </div>

          {rule.description && (
            <p className="text-sm text-gray-500 dark:text-slate-400 mb-3">
              {rule.description}
            </p>
          )}

          {/* Conditions */}
          <div className="mb-2">
            <span className="text-xs text-gray-500 dark:text-slate-400 mr-2">
              IF
            </span>
            <div className="inline-flex flex-wrap gap-1">
              {rule.conditions.map((condition, i) => (
                <React.Fragment key={i}>
                  <ConditionBadge condition={condition} />
                  {i < rule.conditions.length - 1 && (
                    <span className="text-xs text-gray-400 dark:text-slate-500 self-center px-1">
                      {rule.conditionLogic}
                    </span>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div>
            <span className="text-xs text-gray-500 dark:text-slate-400 mr-2">
              THEN
            </span>
            <div className="inline-flex flex-wrap gap-1">
              {rule.actions.map((action, i) => (
                <ActionBadge key={i} action={action} />
              ))}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-1">
          <div className="flex gap-1">
            <button
              onClick={onMoveUp}
              aria-label={`Move ${rule.name} up`}
              disabled={isFirst}
              className="p-1.5 text-gray-400 hover:text-gray-600 dark:text-slate-300 dark:hover:text-gray-300 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ChevronUpIcon className="w-4 h-4" />
            </button>
            <button
              onClick={onMoveDown}
              aria-label={`Move ${rule.name} down`}
              disabled={isLast}
              className="p-1.5 text-gray-400 hover:text-gray-600 dark:text-slate-300 dark:hover:text-gray-300 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ChevronDownIcon className="w-4 h-4" />
            </button>
          </div>
          <button
            onClick={onEdit}
            aria-label={`Edit ${rule.name}`}
            className="p-1.5 text-gray-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400"
          >
            <PencilIcon className="w-4 h-4" />
          </button>
          <button
            onClick={onDelete}
            aria-label={`Delete ${rule.name}`}
            className="p-1.5 text-gray-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400"
          >
            <TrashIcon className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function RuleBuilder({
  onSave,
  onCancel,
  initialRule,
}: {
  onSave: (rule: Partial<TransactionRule>) => void;
  onCancel: () => void;
  initialRule?: TransactionRule;
}) {
  const [name, setName] = useState(initialRule?.name || "");
  const [description, setDescription] = useState(
    initialRule?.description || "",
  );
  const [conditions, setConditions] = useState<RuleCondition[]>(
    initialRule?.conditions || [{ type: "merchant_contains", value: "" }],
  );
  const [conditionLogic, setConditionLogic] = useState<"AND" | "OR">(
    initialRule?.conditionLogic || "AND",
  );
  const [actions, setActions] = useState<RuleAction[]>(
    initialRule?.actions || [{ type: "set_category", value: "Uncategorized" }],
  );

  const addCondition = () => {
    setConditions([...conditions, { type: "merchant_contains", value: "" }]);
  };

  const removeCondition = (index: number) => {
    setConditions(conditions.filter((_, i) => i !== index));
  };

  const updateCondition = (index: number, updates: Partial<RuleCondition>) => {
    setConditions(
      conditions.map((c, i) => (i === index ? { ...c, ...updates } : c)),
    );
  };

  const addAction = () => {
    setActions([...actions, { type: "add_tag", value: "" }]);
  };

  const removeAction = (index: number) => {
    setActions(actions.filter((_, i) => i !== index));
  };

  const updateAction = (index: number, updates: Partial<RuleAction>) => {
    setActions(actions.map((a, i) => (i === index ? { ...a, ...updates } : a)));
  };

  const handleSave = () => {
    if (!name.trim()) return;
    onSave({
      id: initialRule?.id,
      name: name.trim(),
      description: description.trim() || undefined,
      conditions,
      conditionLogic,
      actions,
      isActive: initialRule?.isActive ?? true,
    });
  };

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-6">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
        {initialRule ? "Edit Rule" : "Create New Rule"}
      </h2>

      {/* Name & Description */}
      <div className="space-y-4 mb-6">
        <div>
          <label
            htmlFor="rule-name"
            className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1"
          >
            Rule Name *
          </label>
          <input
            id="rule-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Coffee Shops → Food & Dining"
            className="w-full px-3 py-2 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
          />
        </div>
        <div>
          <label
            htmlFor="rule-description"
            className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1"
          >
            Description (optional)
          </label>
          <input
            id="rule-description"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what this rule does"
            className="w-full px-3 py-2 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
          />
        </div>
      </div>

      {/* Conditions */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-medium text-gray-900 dark:text-white">
            Conditions
          </h3>
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-500 dark:text-slate-400">
              Match
            </span>
            <select
              aria-label="Match all or any condition"
              value={conditionLogic}
              onChange={(e) =>
                setConditionLogic(e.target.value as "AND" | "OR")
              }
              className="px-2 py-1 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded text-sm"
            >
              <option value="AND">ALL conditions</option>
              <option value="OR">ANY condition</option>
            </select>
          </div>
        </div>

        <div className="space-y-3">
          {conditions.map((condition, index) => (
            <div
              key={index}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
            >
              <select
                aria-label={`Condition ${index + 1} type`}
                value={condition.type}
                onChange={(e) => {
                  const type = e.target.value as ConditionType;
                  updateCondition(index, {
                    type,
                    value: defaultConditionValue(type),
                  });
                }}
                className="px-3 py-2 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg text-sm flex-shrink-0"
              >
                {Object.entries(conditionLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-2 flex-1 min-w-0">
                {condition.type === "category_equals" ? (
                  <select
                    aria-label={`Condition ${index + 1} category`}
                    value={condition.value as string}
                    onChange={(e) =>
                      updateCondition(index, { value: e.target.value })
                    }
                    className="flex-1 px-3 py-2 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg text-sm min-w-0"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    aria-label={`Condition ${index + 1} value`}
                    type={condition.type.includes("amount") ? "number" : "text"}
                    value={condition.value}
                    onChange={(e) =>
                      updateCondition(index, {
                        value: condition.type.includes("amount")
                          ? parseFloat(e.target.value) || 0
                          : e.target.value,
                      })
                    }
                    placeholder="Value"
                    className="flex-1 px-3 py-2 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg text-sm min-w-0"
                  />
                )}

                {conditions.length > 1 && (
                  <button
                    onClick={() => removeCondition(index)}
                    aria-label={`Remove condition ${index + 1}`}
                    className="p-2 text-gray-400 dark:text-slate-500 hover:text-red-600 flex-shrink-0"
                  >
                    <XMarkIcon className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <button
          onClick={addCondition}
          className="mt-3 text-sm text-emerald-600 hover:text-emerald-700 font-medium flex items-center gap-1"
        >
          <PlusIcon className="w-4 h-4" />
          Add condition
        </button>
      </div>

      {/* Actions */}
      <div className="mb-6">
        <h3 className="font-medium text-gray-900 dark:text-white mb-3">
          Actions
        </h3>

        <div className="space-y-3">
          {actions.map((action, index) => (
            <div key={index} className="flex items-center gap-2">
              <select
                aria-label={`Action ${index + 1} type`}
                value={action.type}
                onChange={(e) => {
                  const type = e.target.value as ActionType;
                  updateAction(index, {
                    type,
                    value: defaultActionValue(type),
                  });
                }}
                className="px-3 py-2 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg text-sm"
              >
                {Object.entries(actionLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>

              {action.type === "set_category" ? (
                <select
                  aria-label={`Action ${index + 1} category`}
                  value={action.value as string}
                  onChange={(e) =>
                    updateAction(index, { value: e.target.value })
                  }
                  className="flex-1 px-3 py-2 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg text-sm"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              ) : action.type === "mark_tax_deductible" ? (
                <select
                  aria-label={`Action ${index + 1} tax deductible`}
                  value={action.value ? "true" : "false"}
                  onChange={(e) =>
                    updateAction(index, { value: e.target.value === "true" })
                  }
                  className="flex-1 px-3 py-2 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg text-sm"
                >
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </select>
              ) : (
                <input
                  aria-label={`Action ${index + 1} value`}
                  type="text"
                  value={action.value as string}
                  onChange={(e) =>
                    updateAction(index, { value: e.target.value })
                  }
                  placeholder="Value"
                  className="flex-1 px-3 py-2 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg text-sm"
                />
              )}

              {actions.length > 1 && (
                <button
                  onClick={() => removeAction(index)}
                  aria-label={`Remove action ${index + 1}`}
                  className="p-2 text-gray-400 dark:text-slate-500 hover:text-red-600"
                >
                  <XMarkIcon className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        <button
          onClick={addAction}
          className="mt-3 text-sm text-emerald-600 hover:text-emerald-700 font-medium flex items-center gap-1"
        >
          <PlusIcon className="w-4 h-4" />
          Add action
        </button>
      </div>

      {/* Save/Cancel */}
      <div className="flex justify-end gap-3">
        <button
          onClick={onCancel}
          className="px-4 py-2 text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={handleSave}
          disabled={!name.trim()}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {initialRule ? "Update Rule" : "Create Rule"}
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

/** Whether the server accepted the write. A dropped connection is a refusal. */
async function sendRule(
  method: "POST" | "PATCH" | "DELETE",
  ruleId: string | null,
  body?: unknown,
): Promise<boolean> {
  const base = "/api/financial/transaction-rules";
  try {
    const res = await fetch(ruleId ? `${base}/${ruleId}` : base, {
      method,
      ...(body !== undefined && {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export default function TransactionRulesPage() {
  const [rules, setRules] = useState<TransactionRule[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingRule, setEditingRule] = useState<TransactionRule | null>(null);

  /*
   * WHAT THIS REPLACED. `useState(mockRules)` seeded the list with invented
   * rules — "Coffee Shops -> Food & Dining", matching "starbucks" — and
   * loadData was `await new Promise(setTimeout 500)` followed by
   * `setRules(mockRules)`: half a second of spinner over no request at all.
   *
   * EVERY MUTATION WAS LOCAL TOO. Save, Delete, Toggle and the reorder buttons
   * changed React state and nothing else, so a user could build a rule, watch
   * it appear, and lose it on refresh — believing their transactions were
   * being categorised automatically when nothing had been written.
   *
   * All five now go through the real endpoints, and the list is re-read from
   * the server after each one rather than patched locally, so what is on
   * screen is what was actually stored.
   */
  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetch("/api/financial/transaction-rules");
      if (!res.ok) throw new Error(String(res.status));
      const json = await res.json();
      setRules(json?.data?.rules ?? []);
    } catch {
      // Failing to read someone's rules is not the same as their having none.
      setLoadFailed(true);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSave = async (ruleData: Partial<TransactionRule>) => {
    setActionError(null);
    const saved = editingRule
      ? await sendRule("PATCH", editingRule.id, ruleData)
      : await sendRule("POST", null, { ...ruleData, priority: rules.length });
    if (!saved) {
      setActionError("We could not save that rule. Nothing has changed.");
      return;
    }
    setShowBuilder(false);
    setEditingRule(null);
    await loadData();
  };

  const handleEdit = (rule: TransactionRule) => {
    setEditingRule(rule);
    setShowBuilder(true);
  };

  const handleDelete = async (ruleId: string) => {
    setActionError(null);
    // Only drop the row when the server says it is gone.
    if (!(await sendRule("DELETE", ruleId))) {
      setActionError("We could not delete that rule. Nothing has changed.");
      return;
    }
    await loadData();
  };

  const handleToggle = async (ruleId: string) => {
    const rule = rules.find((r) => r.id === ruleId);
    if (!rule) return;
    setActionError(null);
    if (!(await sendRule("PATCH", ruleId, { isActive: !rule.isActive }))) {
      setActionError("We could not change that rule. Nothing has changed.");
      return;
    }
    await loadData();
  };

  /**
   * Reordering changes `priority`, which decides which rule wins when two
   * match the same transaction — so it has to be persisted, not just shown.
   * Both moved rows are PATCHed and the list re-read; if either write fails
   * the order on screen goes back to what the server holds.
   */
  const swapPriority = async (a: number, b: number) => {
    const first = rules[a];
    const second = rules[b];
    if (!first || !second) return;
    setActionError(null);
    const results = await Promise.all([
      sendRule("PATCH", first.id, { priority: b }),
      sendRule("PATCH", second.id, { priority: a }),
    ]);
    if (results.includes(false)) {
      setActionError("We could not reorder those rules. The list shows the saved order.");
    }
    await loadData();
  };

  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    void swapPriority(index, index - 1);
  };

  const handleMoveDown = (index: number) => {
    if (index === rules.length - 1) return;
    void swapPriority(index, index + 1);
  };

  const handleRefresh = useCallback(async () => {
    await loadData();
  }, [loadData]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-slate-900 p-4 sm:p-6">
        <div className="max-w-4xl mx-auto animate-pulse space-y-6"
          role="status"
          aria-label="Loading your rules"
        >
          {/* Header skeleton */}
          <div className="flex items-center justify-between">
            <div>
              <div className="h-7 bg-gray-200 dark:bg-slate-700 rounded w-48 mb-2"></div>
              <div className="h-4 bg-gray-200 dark:bg-slate-700 rounded w-64"></div>
            </div>
            <div className="h-10 bg-gray-200 dark:bg-slate-700 rounded-lg w-32"></div>
          </div>
          {/* Rule cards skeleton */}
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-5"
            >
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 bg-gray-200 dark:bg-slate-700 rounded-lg"></div>
                <div className="flex-1">
                  <div className="h-5 bg-gray-200 dark:bg-slate-700 rounded w-40 mb-2"></div>
                  <div className="h-4 bg-gray-200 dark:bg-slate-700 rounded w-full mb-3"></div>
                  <div className="flex gap-2">
                    <div className="h-6 bg-gray-200 dark:bg-slate-700 rounded-full w-20"></div>
                    <div className="h-6 bg-gray-200 dark:bg-slate-700 rounded-full w-24"></div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (loadFailed) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-slate-900 p-6">
        <div className="max-w-4xl mx-auto space-y-6">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            Transaction Rules
          </h1>
          <LoadError
            message="We could not load your rules."
            onRetry={() => void loadData()}
          />
        </div>
      </div>
    );
  }

  return (
    <PullToRefresh
      onRefresh={handleRefresh}
      className="min-h-screen bg-gray-50 dark:bg-slate-900 p-6"
    >
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              Transaction Rules
            </h1>
            <p className="text-gray-500 dark:text-slate-400">
              Save rules for how your transactions should be sorted
            </p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => loadData()}
              aria-label="Refresh rules"
              className="p-2 text-gray-500 hover:text-gray-700 dark:text-slate-400 dark:hover:text-gray-200"
            >
              <ArrowPathIcon className="w-5 h-5" />
            </button>
            {!showBuilder && (
              <button
                onClick={() => {
                  setEditingRule(null);
                  setShowBuilder(true);
                }}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium flex items-center gap-2"
              >
                <PlusIcon className="w-5 h-5" />
                New Rule
              </button>
            )}
          </div>
        </div>

        {actionError && (
          <p
            role="alert"
            className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300"
          >
            {actionError}
          </p>
        )}

        {/* Rule Builder */}
        {showBuilder && (
          <div className="mb-6">
            <RuleBuilder
              initialRule={editingRule || undefined}
              onSave={handleSave}
              onCancel={() => {
                setShowBuilder(false);
                setEditingRule(null);
              }}
            />
          </div>
        )}

        {/* Rules List */}
        {!showBuilder && (
          <div className="space-y-4">
            {rules.length === 0 ? (
              <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700">
                <EmptyState
                  type="no-rules"
                  title="No rules yet"
                  description="Write down how you want transactions sorted. Rules are saved but are not applied to your transactions yet."
                  primaryAction={{
                    label: "Create Your First Rule",
                    onClick: () => setShowBuilder(true),
                    icon: <PlusIcon className="w-5 h-5" />,
                  }}
                />
              </div>
            ) : (
              rules.map((rule, index) => (
                <RuleCard
                  key={rule.id}
                  rule={rule}
                  onEdit={() => handleEdit(rule)}
                  onDelete={() => handleDelete(rule.id)}
                  onToggle={() => handleToggle(rule.id)}
                  onMoveUp={() => handleMoveUp(index)}
                  onMoveDown={() => handleMoveDown(index)}
                  isFirst={index === 0}
                  isLast={index === rules.length - 1}
                />
              ))
            )}
          </div>
        )}

        {/* Info */}
        {!showBuilder && rules.length > 0 && (
          <div className="mt-6 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
            <h2 className="font-medium text-blue-800 dark:text-blue-300 mb-1">
              How rules work
            </h2>
            <p className="text-sm text-blue-700 dark:text-blue-400">
              Your rules are saved here, but they are not applied to your
              transactions yet. Use the arrows to set the order you want.
            </p>
          </div>
        )}
      </div>
    </PullToRefresh>
  );
}
