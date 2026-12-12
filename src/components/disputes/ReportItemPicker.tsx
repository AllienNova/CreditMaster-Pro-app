"use client";

/**
 * The items on the user's own credit reports that can be disputed, offered by
 * the dispute form so a dispute names what a report actually shows.
 *
 * A bureau corrects only its own report: a dispute about an item another
 * bureau reports is answered "not on our file". So an item is offered only to
 * a dispute with the bureau whose report shows it, plus items whose bureau was
 * not recorded, which are marked as such.
 */

import { useEffect, useState } from "react";
import type { Bureau } from "@/lib/disputes/dispute-service";

/** One disputable item, as GET /api/credit-repair/disputable-items answers it. */
export interface ReportItem {
  id: string;
  accountName: string;
  status: string;
  balance: number | null;
  type: "account" | "inquiry";
  bureau: Bureau | null;
  accountType: string | null;
}

export type ReportItems =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; items: ReportItem[] };

const BUREAU_NAMES: Record<Bureau, string> = {
  experian: "Experian",
  equifax: "Equifax",
  transunion: "TransUnion",
};

/** The form's item type for a tradeline's own `account_type`, where it names one. */
const ITEM_TYPE_OF_ACCOUNT = new Map<string, string>([
  ["credit_card", "Credit Card"],
  ["auto_loan", "Auto Loan"],
  ["mortgage", "Mortgage"],
  ["student_loan", "Student Loan"],
  ["personal_loan", "Personal Loan"],
]);

/** Both payment-status spellings stored (src/types/credit-bureau.ts, src/lib/credit-bureau/types.ts). */
const STATUS_WORDS = new Map<string, string>([
  ["late", "reported late"],
  ["late_30", "30 days late"],
  ["late_60", "60 days late"],
  ["late_90", "90 days late"],
  ["late_120", "120 days late"],
  ["charge_off", "charged off"],
  ["charged_off", "charged off"],
  ["collection", "in collection"],
]);

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** True when a dispute with `bureau` may name the item. */
export function isOnReportOf(item: ReportItem, bureau: Bureau): boolean {
  return item.bureau === null || item.bureau === bureau;
}

function describeStatus(item: ReportItem): string {
  const status = item.status.toLowerCase();
  if (item.type === "inquiry") return `${status} inquiry`;
  const words = STATUS_WORDS.get(status) ?? status.replace(/[_-]+/g, " ");
  return item.balance === null ? words : `${words}, balance ${USD.format(item.balance)}`;
}

function itemTypeOf(item: ReportItem): string | null {
  const status = item.status.toLowerCase();
  if (item.type === "inquiry") return status === "hard" ? "Hard Inquiry" : null;
  if (status.includes("collection")) return "Collection Account";
  return ITEM_TYPE_OF_ACCOUNT.get(item.accountType ?? "") ?? null;
}

/**
 * What the form fills in for a picked item: its description in the report's
 * own terms, and its type where the report says it (`null` keeps the user's).
 */
export function prefillFor(item: ReportItem): {
  itemType: string | null;
  itemDescription: string;
} {
  return {
    itemType: itemTypeOf(item),
    itemDescription: `${item.accountName}, ${describeStatus(item)}`,
  };
}

async function fetchReportItems(): Promise<ReportItems> {
  try {
    const response = await fetch("/api/credit-repair/disputable-items");
    if (!response.ok) return { status: "failed" };
    const body = (await response.json()) as { items?: ReportItem[] };
    return Array.isArray(body.items)
      ? { status: "ready", items: body.items }
      : { status: "failed" };
  } catch {
    // No answer, or one that is not the route's JSON: shown as a failed load.
    return { status: "failed" };
  }
}

/**
 * The signed-in user's disputable items, loaded once and again on `retry`.
 * An answer counts only for the user and attempt that asked for it, so a
 * late answer for an earlier session is never shown.
 */
export function useReportItems(userId: string | undefined): {
  reportItems: ReportItems;
  retry: () => void;
} {
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ key: string; items: ReportItems } | null>(null);
  const key = `${userId}:${attempt}`;

  useEffect(() => {
    if (!userId) return;
    let current = true;
    void fetchReportItems().then((items) => {
      if (current) setAnswer({ key, items });
    });
    return () => {
      current = false;
    };
  }, [userId, key]);

  return {
    reportItems: answer?.key === key ? answer.items : { status: "loading" },
    retry: () => setAttempt((n) => n + 1),
  };
}

function elsewhereNote(count: number): string {
  return count === 1
    ? "1 item on another bureau's report is not shown. A bureau can only correct its own report."
    : `${count} items on other bureaus' reports are not shown. A bureau can only correct its own report.`;
}

function ItemChoice({
  item,
  picked,
  onPick,
}: {
  item: ReportItem;
  picked: boolean;
  onPick: (item: ReportItem) => void;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${
        picked
          ? "border-blue-500 bg-blue-50 dark:bg-slate-700"
          : "border-gray-200 dark:border-slate-600"
      }`}
    >
      <input
        type="radio"
        name="dispute-report-item"
        value={item.id}
        checked={picked}
        onChange={() => onPick(item)}
        className="mt-1"
      />
      <span>
        <span className="block font-medium text-gray-900 dark:text-white">
          {item.accountName}
        </span>
        <span className="block text-sm text-gray-600 dark:text-slate-300">
          {describeStatus(item)}
        </span>
        {item.bureau === null && (
          <span className="mt-1 block text-xs font-medium text-amber-700 dark:text-amber-300">
            Bureau not recorded
          </span>
        )}
      </span>
    </label>
  );
}

export default function ReportItemPicker({
  bureau,
  reportItems,
  pickedItemId,
  onPick,
  onRetry,
}: {
  bureau: Bureau;
  reportItems: ReportItems;
  pickedItemId: string | null;
  onPick: (item: ReportItem) => void;
  onRetry: () => void;
}) {
  if (reportItems.status === "loading") {
    return (
      <p role="status" className="mb-6 text-gray-600 dark:text-slate-300">
        Loading the items on your report...
      </p>
    );
  }

  if (reportItems.status === "failed") {
    return (
      <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-800 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200">
        <p className="font-medium">Your report items could not be loaded</p>
        <p className="mt-1 text-sm">You can still describe the item yourself below.</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 text-sm font-medium underline"
        >
          Try again
        </button>
      </div>
    );
  }

  if (reportItems.items.length === 0) {
    return (
      <div className="mb-6 rounded-lg border border-gray-200 p-4 dark:border-slate-600">
        <p className="font-medium text-gray-900 dark:text-white">
          Nothing on your report is disputable right now
        </p>
        <p className="mt-1 text-sm text-gray-600 dark:text-slate-300">
          We found no negative accounts or undisputed inquiries on your credit
          reports. You can still describe an item yourself below.
        </p>
      </div>
    );
  }

  const bureauName = BUREAU_NAMES[bureau];
  const offered = reportItems.items.filter((item) => isOnReportOf(item, bureau));
  const elsewhere = reportItems.items.length - offered.length;

  return (
    <div className="mb-6 space-y-2">
      {offered.length === 0 ? (
        <p className="font-medium text-gray-900 dark:text-white">
          Nothing on your {bureauName} report is disputable right now
        </p>
      ) : (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium text-gray-700 dark:text-slate-200">
            Items on your {bureauName} report
          </legend>
          {offered.map((item) => (
            <ItemChoice
              key={item.id}
              item={item}
              picked={item.id === pickedItemId}
              onPick={onPick}
            />
          ))}
        </fieldset>
      )}
      {offered.some((item) => item.bureau === null) && (
        <p className="text-sm text-gray-500 dark:text-slate-400">
          {`For an item marked Bureau not recorded, check that your ${bureauName} report shows it before you dispute it.`}
        </p>
      )}
      {elsewhere > 0 && (
        <p className="text-sm text-gray-500 dark:text-slate-400">
          {elsewhereNote(elsewhere)}
        </p>
      )}
    </div>
  );
}
