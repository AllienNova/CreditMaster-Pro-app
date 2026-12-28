"use client";

import { useCallback, useState } from "react";
import {
  ACTION_CLASS,
  LoadError,
  LoadingPanel,
} from "@/components/financial/LoadStates";
import { fetchJson, useLoad } from "@/components/financial/useLoad";
import type {
  AssetType,
  Holding,
} from "@/lib/investments/types/portfolio.types";
import { FigureCard } from "./FigureCard";
import {
  ASSET_TYPES,
  AddHoldingDialog,
  DeleteHoldingDialog,
  EditHoldingDialog,
} from "./HoldingDialogs";
import { HoldingsTable } from "./HoldingsTable";
import {
  money,
  signedMoney,
  signedPercent,
  summarizeHoldings,
} from "./holdingFigures";
import { holdingsToCsv } from "./holdingsCsv";

type AssetFilter = AssetType | "all";

type OpenDialog =
  | { kind: "add" }
  | { kind: "edit"; holding: Holding }
  | { kind: "delete"; holding: Holding };

interface HoldingsResponse {
  success: boolean;
  data?: Holding[];
}

async function loadHoldings(): Promise<Holding[]> {
  const result = await fetchJson<HoldingsResponse>("/api/investments/holdings");
  if (!result.success || !result.data) {
    throw new Error("The holdings response had no data");
  }
  return result.data;
}

function downloadCsv(holdings: Holding[]) {
  const blob = new Blob([holdingsToCsv(holdings)], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `holdings-${new Date().toISOString().split("T")[0]}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function HoldingsManagement() {
  const { data, failed, reload } = useLoad(loadHoldings);
  const [filter, setFilter] = useState<AssetFilter>("all");
  const [dialog, setDialog] = useState<OpenDialog | null>(null);

  const closeDialog = useCallback(() => setDialog(null), []);
  const handleChanged = () => {
    setDialog(null);
    void reload();
  };

  if (failed) {
    return (
      <LoadError
        message="We could not load your holdings."
        onRetry={() => void reload()}
      />
    );
  }

  if (!data) return <LoadingPanel label="Loading your holdings" />;

  const shown =
    filter === "all" ? data : data.filter((h) => h.assetType === filter);

  return (
    <div className="space-y-6">
      {shown.length > 0 && <HoldingFigures holdings={shown} />}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setDialog({ kind: "add" })}
            data-testid="add-holding-button"
            className={ACTION_CLASS}
          >
            Add holding
          </button>
          <button
            type="button"
            onClick={() => downloadCsv(shown)}
            disabled={shown.length === 0}
            className="px-4 py-2 bg-gray-100 text-gray-700 dark:text-slate-300 rounded-lg hover:bg-gray-200 dark:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-50"
          >
            Export CSV
          </button>
        </div>
        <div className="flex items-center gap-2">
          <label
            htmlFor="filter-type"
            className="text-sm text-gray-600 dark:text-slate-300"
          >
            Asset type
          </label>
          <select
            id="filter-type"
            value={filter}
            onChange={(event) => setFilter(event.target.value as AssetFilter)}
            data-testid="filter-type-select"
            className="px-3 py-2 bg-white dark:bg-slate-700 text-gray-900 dark:text-white border border-gray-300 dark:border-slate-600 rounded-lg text-sm"
          >
            <option value="all">All types</option>
            {ASSET_TYPES.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <HoldingsTable
        title="Your holdings"
        holdings={shown}
        emptyMessage={
          data.length === 0
            ? "No holdings yet. Add your first one to see its value here."
            : "No holdings of this type."
        }
        renderActions={(holding) => (
          <>
            <button
              type="button"
              onClick={() => setDialog({ kind: "edit", holding })}
              aria-label={`Edit ${holding.symbol}`}
              className="text-emerald-700 dark:text-emerald-400 hover:underline mr-3"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => setDialog({ kind: "delete", holding })}
              aria-label={`Delete ${holding.symbol}`}
              className="text-red-600 dark:text-red-400 hover:underline"
            >
              Delete
            </button>
          </>
        )}
      />

      {dialog?.kind === "add" && (
        <AddHoldingDialog onClose={closeDialog} onSuccess={handleChanged} />
      )}
      {dialog?.kind === "edit" && (
        <EditHoldingDialog
          holding={dialog.holding}
          onClose={closeDialog}
          onSuccess={handleChanged}
        />
      )}
      {dialog?.kind === "delete" && (
        <DeleteHoldingDialog
          holding={dialog.holding}
          onClose={closeDialog}
          onSuccess={handleChanged}
        />
      )}
    </div>
  );
}

function HoldingFigures({ holdings }: { holdings: Holding[] }) {
  const { totalValue, totalCost, gain, gainPercent } =
    summarizeHoldings(holdings);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <FigureCard title="Holdings shown" value={String(holdings.length)} />
      <FigureCard title="Total Value" value={money(totalValue)} />
      <FigureCard title="Total Cost" value={money(totalCost)} />
      <FigureCard
        title="Total Gain/Loss"
        value={signedMoney(gain)}
        note={
          gain === null
            ? "Needs a saved price"
            : `${signedPercent(gainPercent)} on holdings with a saved price`
        }
        trend={gain}
      />
    </div>
  );
}
