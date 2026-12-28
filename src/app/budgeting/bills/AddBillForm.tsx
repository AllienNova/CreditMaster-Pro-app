"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { BillCategory, BillFrequency } from "@/lib/financial/types/bill.types";

const CATEGORIES: { value: BillCategory; label: string }[] = [
  { value: "utilities", label: "Utilities" },
  { value: "rent", label: "Rent" },
  { value: "mortgage", label: "Mortgage" },
  { value: "insurance", label: "Insurance" },
  { value: "subscription", label: "Subscription" },
  { value: "loan", label: "Loan" },
  { value: "credit_card", label: "Credit card" },
  { value: "phone", label: "Phone" },
  { value: "internet", label: "Internet" },
  { value: "streaming", label: "Streaming" },
  { value: "other", label: "Other" },
];

const FREQUENCIES: { value: BillFrequency; label: string }[] = [
  { value: "weekly", label: "Weekly" },
  { value: "biweekly", label: "Every two weeks" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "yearly", label: "Yearly" },
];

const FIELD =
  "w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-emerald-500";
const LABEL =
  "block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1";

async function saveBill(bill: Record<string, unknown>): Promise<void> {
  const {
    data: { session },
  } = await createClient().auth.getSession();
  if (!session) throw new Error("Sign in to add a bill.");

  const res = await fetch("/api/financial/bills", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(bill),
  });
  if (!res.ok) {
    throw new Error("We could not save this bill. Nothing was added.");
  }
}

export function AddBillForm({
  onAdded,
  onCancel,
}: {
  onAdded: () => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const merchantName = String(form.get("merchantName") ?? "").trim();
    const amount = Number(form.get("amount"));
    const nextDueDate = String(form.get("nextDueDate") ?? "");

    if (!merchantName || !(amount > 0) || !nextDueDate) {
      setError("Enter a name, an amount above zero and a due date.");
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      await saveBill({
        merchantName,
        amount,
        nextDueDate,
        category: form.get("category"),
        frequency: form.get("frequency"),
        isAutoPay: form.get("isAutoPay") === "on",
      });
      onAdded();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "We could not save this bill. Nothing was added.",
      );
      setIsSaving(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={handleSubmit} noValidate>
      <div>
        <label htmlFor="bill-name" className={LABEL}>
          Biller
        </label>
        <input
          id="bill-name"
          name="merchantName"
          type="text"
          required
          className={FIELD}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="bill-amount" className={LABEL}>
            Amount
          </label>
          <input
            id="bill-amount"
            name="amount"
            type="number"
            min="0.01"
            step="0.01"
            required
            className={FIELD}
          />
        </div>
        <div>
          <label htmlFor="bill-due" className={LABEL}>
            Next due date
          </label>
          <input
            id="bill-due"
            name="nextDueDate"
            type="date"
            required
            className={FIELD}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="bill-category" className={LABEL}>
            Category
          </label>
          <select id="bill-category" name="category" className={FIELD}>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="bill-frequency" className={LABEL}>
            How often
          </label>
          <select
            id="bill-frequency"
            name="frequency"
            defaultValue="monthly"
            className={FIELD}
          >
            {FREQUENCIES.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id="bill-autopay"
          name="isAutoPay"
          className="w-4 h-4 rounded border-gray-300 dark:border-slate-600 text-emerald-600 focus:ring-emerald-500"
        />
        <label
          htmlFor="bill-autopay"
          className="text-sm text-gray-700 dark:text-slate-300"
        >
          I pay this by autopay
        </label>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="flex gap-3 pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg font-medium hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSaving}
          className="flex-1 py-2 bg-emerald-600 text-white rounded-lg font-medium hover:bg-emerald-700 transition-colors disabled:opacity-50"
        >
          {isSaving ? "Saving..." : "Save bill"}
        </button>
      </div>
    </form>
  );
}
