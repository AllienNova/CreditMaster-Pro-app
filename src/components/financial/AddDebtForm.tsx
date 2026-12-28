"use client";

import { useState, type FormEvent } from "react";
import type { DebtType } from "@/lib/financial/types/debt-payoff.types";
import { ACTION_CLASS } from "./LoadStates";

export const DEBT_TYPE_LABELS: Record<DebtType, string> = {
  credit_card: "Credit Card",
  student_loan: "Student Loan",
  auto_loan: "Auto Loan",
  mortgage: "Mortgage",
  personal_loan: "Personal Loan",
  medical: "Medical",
  other: "Other",
};

const FIELD_CLASS =
  "mt-1 w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-white";

const AMOUNT_FIELDS = [
  { name: "balance", label: "Balance owed ($)", min: "0.01" },
  { name: "interestRate", label: "Interest rate (APR %)", min: "0" },
  { name: "minimumPayment", label: "Minimum monthly payment ($)", min: "0.01" },
] as const;

export function AddDebtForm({
  onSaved,
  onCancel,
}: {
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setFailed(false);
    try {
      const response = await fetch("/api/financial/debt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: String(form.get("name")).trim(),
          type: form.get("type"),
          balance: Number(form.get("balance")),
          interestRate: Number(form.get("interestRate")),
          minimumPayment: Number(form.get("minimumPayment")),
        }),
      });
      if (!response.ok) throw new Error(`Debt save: ${response.status}`);
      onSaved();
    } catch (error) {
      console.error("Failed to save debt:", error);
      setFailed(true);
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Add a debt"
      className="bg-white dark:bg-slate-800 rounded-xl shadow p-6 grid gap-4 sm:grid-cols-2 text-left"
    >
      <label className="text-sm text-gray-700 dark:text-slate-200">
        Name
        <input
          name="name"
          required
          placeholder="Store card"
          className={FIELD_CLASS}
        />
      </label>
      <label className="text-sm text-gray-700 dark:text-slate-200">
        Type
        <select name="type" className={FIELD_CLASS}>
          {Object.entries(DEBT_TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {AMOUNT_FIELDS.map((field) => (
        <label
          key={field.name}
          className="text-sm text-gray-700 dark:text-slate-200"
        >
          {field.label}
          <input
            name={field.name}
            type="number"
            required
            min={field.min}
            step="0.01"
            className={FIELD_CLASS}
          />
        </label>
      ))}
      <div className="sm:col-span-2 flex items-center gap-3">
        <button type="submit" disabled={saving} className={ACTION_CLASS}>
          {saving ? "Saving" : "Save debt"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-gray-700 dark:text-slate-200"
        >
          Cancel
        </button>
      </div>
      {failed && (
        <p role="alert" className="sm:col-span-2 text-red-700 dark:text-red-300">
          The debt could not be saved. Please try again.
        </p>
      )}
    </form>
  );
}
