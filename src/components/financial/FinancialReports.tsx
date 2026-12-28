"use client";

/**
 * Downloads from /api/financial/export. The server keeps no copy, so there is
 * no list of past reports. Only the types and formats it can produce are shown.
 */

import { useId, useState } from "react";
import { ACTION_CLASS } from "./LoadStates";

const REPORT_TYPES = [
  { value: "spending", label: "Spending by category and merchant" },
  { value: "budgets", label: "Budgets" },
  { value: "bills", label: "Bills" },
  { value: "all", label: "Budgets and bills together" },
] as const;

const FORMATS = [
  { value: "csv", label: "CSV (spreadsheet)" },
  { value: "json", label: "JSON (data)" },
] as const;

// The route applies a period to spending only.
const PERIODS = [
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "365", label: "Last 12 months" },
] as const;

type DownloadState = "idle" | "working" | "done" | "failed";

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function filenameFrom(response: Response, fallback: string): string {
  const header = response.headers.get("Content-Disposition") ?? "";
  return /filename="([^"]+)"/.exec(header)?.[1] ?? fallback;
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div>
      <label
        htmlFor={id}
        className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-1"
      >
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-gray-900 dark:text-white"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function FinancialReports() {
  const [type, setType] = useState<string>("spending");
  const [format, setFormat] = useState<string>("csv");
  const [days, setDays] = useState<string>("90");
  const [state, setState] = useState<DownloadState>("idle");

  const handleDownload = async () => {
    setState("working");
    try {
      const query = new URLSearchParams({ type, format });
      if (type === "spending") query.set("days", days);

      const response = await fetch(`/api/financial/export?${query}`);
      if (!response.ok) throw new Error(`Export answered ${response.status}`);

      saveBlob(
        await response.blob(),
        filenameFrom(response, `${type}.${format}`),
      );
      setState("done");
    } catch (error) {
      console.error("Error downloading report:", error);
      setState("failed");
    }
  };

  return (
    <section className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-1">
        Download a report
      </h2>
      <p className="text-gray-600 dark:text-slate-300 mb-4">
        Built from your saved budgets, bills and linked transactions.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
        <SelectField
          label="Report"
          value={type}
          options={REPORT_TYPES}
          onChange={setType}
        />
        {type === "spending" && (
          <SelectField
            label="Period"
            value={days}
            options={PERIODS}
            onChange={setDays}
          />
        )}
        <SelectField
          label="Format"
          value={format}
          options={FORMATS}
          onChange={setFormat}
        />
      </div>
      <button
        type="button"
        onClick={() => void handleDownload()}
        disabled={state === "working"}
        className={`${ACTION_CLASS} disabled:opacity-50`}
      >
        {state === "working" ? "Preparing..." : "Download"}
      </button>
      {state === "done" && (
        <p role="status" className="mt-3 text-gray-700 dark:text-slate-200">
          Your report was downloaded. We do not keep a copy.
        </p>
      )}
      {state === "failed" && (
        <p role="alert" className="mt-3 text-red-700 dark:text-red-400">
          We could not create the report. Try again.
        </p>
      )}
    </section>
  );
}
