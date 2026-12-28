"use client";

/**
 * Auto-Save Toggle Component
 *
 * Records a monthly amount a person plans to save. Nothing transfers money, so
 * the copy must never say that it does.
 */

import { useState } from "react";

interface AutoSaveToggleProps {
  goalId: string;
  enabled: boolean;
  amount: number;
  onToggle: (
    goalId: string,
    enabled: boolean,
    amount?: number,
  ) => Promise<void>;
}

export default function AutoSaveToggle({
  goalId,
  enabled,
  amount,
  onToggle,
}: AutoSaveToggleProps) {
  const [isEnabled, setIsEnabled] = useState(enabled);
  const [saveAmount, setSaveAmount] = useState(amount);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [invalid, setInvalid] = useState(false);

  const formatCurrency = (amount: number): string => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const handleToggle = async () => {
    setSaving(true);
    try {
      const newEnabled = !isEnabled;
      await onToggle(goalId, newEnabled, saveAmount);
      setIsEnabled(newEnabled);
      if (newEnabled && saveAmount === 0) {
        setIsEditing(true);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAmountChange = async () => {
    if (saveAmount <= 0) {
      setInvalid(true);
      return;
    }

    setInvalid(false);
    setSaving(true);
    try {
      await onToggle(goalId, isEnabled, saveAmount);
      setIsEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700">
      <div className="flex items-center justify-between mb-3">
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <div>
              <div className="font-medium text-gray-900 dark:text-white">
                Monthly saving plan
              </div>
              <div className="text-sm text-gray-600 dark:text-slate-300">
                {isEnabled
                  ? `Planning to save ${formatCurrency(saveAmount)} a month`
                  : "Set an amount to aim for each month"}
              </div>
            </div>
          </div>
        </div>
        <button
          type="button"
          aria-label="Monthly saving plan"
          aria-pressed={isEnabled}
          onClick={handleToggle}
          disabled={saving}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:opacity-50 ${
            isEnabled ? "bg-emerald-600" : "bg-gray-300"
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white dark:bg-slate-800 transition-transform ${
              isEnabled ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      {/* Amount Editor */}
      {isEnabled && (
        <div className="mt-3 pt-3 border-t border-gray-200 dark:border-slate-700">
          {isEditing ? (
            <div className="flex items-center gap-2">
              <div className="flex-1 relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-slate-400">
                  $
                </span>
                <input
                  type="number"
                  aria-label="Monthly amount"
                  aria-invalid={invalid}
                  value={saveAmount}
                  onChange={(e) =>
                    setSaveAmount(parseFloat(e.target.value) || 0)
                  }
                  className="w-full pl-8 pr-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  placeholder="100"
                  min="0"
                  step="10"
                />
              </div>
              <button
                onClick={handleAmountChange}
                disabled={saving}
                className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors disabled:opacity-50"
              >
                {saving ? "..." : "Save"}
              </button>
              <button
                onClick={() => {
                  setIsEditing(false);
                  setInvalid(false);
                  setSaveAmount(amount);
                }}
                className="px-4 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors"
              >
                Cancel
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <div className="text-sm text-gray-700 dark:text-slate-200">
                Monthly amount:{" "}
                <span className="font-semibold">
                  {formatCurrency(saveAmount)}
                </span>
              </div>
              <button
                onClick={() => setIsEditing(true)}
                className="text-sm text-emerald-600 hover:text-emerald-700 font-medium"
              >
                Edit
              </button>
            </div>
          )}
        </div>
      )}

      {invalid && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
          Enter an amount above $0.
        </p>
      )}

      {/* Info */}
      {isEnabled && !isEditing && (
        <div className="mt-3 p-2 bg-white dark:bg-slate-800/50 rounded text-xs text-gray-600 dark:text-slate-300">
          This is a plan only. Move the money yourself; no transfer is made for you.
        </div>
      )}
    </div>
  );
}
