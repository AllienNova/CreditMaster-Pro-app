"use client";

/** Dialogs that add, change and delete a holding. */

import { useState, type FormEvent, type ReactNode } from "react";
import Modal from "@/components/ui/Modal";
import type {
  AssetType,
  Holding,
} from "@/lib/investments/types/portfolio.types";

const FIELD =
  "w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-white";
const LABEL =
  "block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1";
const CANCEL =
  "px-4 py-2 text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg disabled:opacity-50";
const SAVE =
  "px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50";
const DELETE =
  "px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50";

export const ASSET_TYPES: ReadonlyArray<{ value: AssetType; label: string }> = [
  { value: "stock", label: "Stock" },
  { value: "etf", label: "ETF" },
  { value: "mutual_fund", label: "Mutual fund" },
  { value: "bond", label: "Bond" },
  { value: "crypto", label: "Crypto" },
  { value: "other", label: "Other" },
];

class RequestError extends Error {}

/** Sends one change; a refused or dropped request throws a readable message. */
async function sendChange(
  url: string,
  method: "POST" | "PATCH" | "DELETE",
  failure: string,
  body?: object,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      ...(body && {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
  } catch {
    throw new RequestError(`${failure} Check your connection and try again.`);
  }
  if (!response.ok) throw new RequestError(`${failure} Please try again.`);
}

function useChange(onSuccess: () => void) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (change: () => Promise<void>) => {
    setSaving(true);
    setError(null);
    try {
      await change();
    } catch (err) {
      setError(
        err instanceof RequestError ? err.message : "Something went wrong.",
      );
      setSaving(false);
      return;
    }
    onSuccess();
  };

  return { saving, error, setError, run };
}

function parsePositive(value: string): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

const POSITIVE_MESSAGE = "Shares and average cost must be greater than 0.";

function NumberField({
  id,
  label,
  value,
  onChange,
  testId,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  testId: string;
}) {
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        step="any"
        min="0"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        data-testid={testId}
        className={FIELD}
        required
      />
    </div>
  );
}

function DialogFooter({
  error,
  saving,
  onClose,
  children,
}: {
  error: string | null;
  saving: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-3 pt-4">
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className={CANCEL}
        >
          Cancel
        </button>
        {children}
      </div>
    </>
  );
}

interface DialogProps {
  /** Must be stable: Modal moves focus again whenever it changes. */
  onClose: () => void;
  onSuccess: () => void;
}

export function AddHoldingDialog({ onClose, onSuccess }: DialogProps) {
  const [symbol, setSymbol] = useState("");
  const [name, setName] = useState("");
  const [shares, setShares] = useState("");
  const [cost, setCost] = useState("");
  const [assetType, setAssetType] = useState<AssetType>("stock");
  const { saving, error, setError, run } = useChange(onSuccess);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedSymbol = symbol.trim().toUpperCase();
    const shareCount = parsePositive(shares);
    const averageCostBasis = parsePositive(cost);
    if (!trimmedSymbol) return setError("Enter a symbol.");
    if (shareCount === null || averageCostBasis === null) {
      return setError(POSITIVE_MESSAGE);
    }
    void run(() =>
      sendChange(
        "/api/investments/holdings",
        "POST",
        "The holding was not added.",
        {
          symbol: trimmedSymbol,
          name: name.trim() || undefined,
          shares: shareCount,
          averageCostBasis,
          assetType,
        },
      ),
    );
  };

  return (
    <Modal isOpen onClose={onClose} title="Add a holding">
      <form
        onSubmit={handleSubmit}
        className="space-y-4"
        data-testid="add-holding-modal"
        noValidate
      >
        <div>
          <label htmlFor="add-symbol" className={LABEL}>
            Symbol
          </label>
          <input
            id="add-symbol"
            type="text"
            value={symbol}
            onChange={(event) => setSymbol(event.target.value)}
            data-testid="holding-symbol-input"
            className={FIELD}
            required
          />
        </div>
        <div>
          <label htmlFor="add-name" className={LABEL}>
            Name (optional)
          </label>
          <input
            id="add-name"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            data-testid="holding-name-input"
            className={FIELD}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <NumberField
            id="add-shares"
            label="Shares"
            value={shares}
            onChange={setShares}
            testId="holding-shares-input"
          />
          <NumberField
            id="add-cost"
            label="Avg cost (USD)"
            value={cost}
            onChange={setCost}
            testId="holding-cost-input"
          />
        </div>
        <div>
          <label htmlFor="add-type" className={LABEL}>
            Asset type
          </label>
          <select
            id="add-type"
            value={assetType}
            onChange={(event) => setAssetType(event.target.value as AssetType)}
            data-testid="holding-asset-type-select"
            className={FIELD}
          >
            {ASSET_TYPES.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <DialogFooter error={error} saving={saving} onClose={onClose}>
          <button type="submit" disabled={saving} className={SAVE}>
            {saving ? "Saving" : "Save holding"}
          </button>
        </DialogFooter>
      </form>
    </Modal>
  );
}

function initialValue(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value)
    ? String(value)
    : "";
}

export function EditHoldingDialog({
  holding,
  onClose,
  onSuccess,
}: DialogProps & { holding: Holding }) {
  const [shares, setShares] = useState(initialValue(holding.shares));
  const [cost, setCost] = useState(initialValue(holding.averageCostBasis));
  const { saving, error, setError, run } = useChange(onSuccess);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const shareCount = parsePositive(shares);
    const averageCostBasis = parsePositive(cost);
    if (shareCount === null || averageCostBasis === null) {
      return setError(POSITIVE_MESSAGE);
    }
    void run(() =>
      sendChange(
        `/api/investments/holdings/${holding.id}`,
        "PATCH",
        "Your changes were not saved.",
        { shares: shareCount, averageCostBasis },
      ),
    );
  };

  return (
    <Modal isOpen onClose={onClose} title={`Edit ${holding.symbol}`}>
      <form
        onSubmit={handleSubmit}
        className="space-y-4"
        data-testid="edit-holding-modal"
        noValidate
      >
        <NumberField
          id="edit-shares"
          label="Shares"
          value={shares}
          onChange={setShares}
          testId="edit-holding-shares-input"
        />
        <NumberField
          id="edit-cost"
          label="Avg cost (USD)"
          value={cost}
          onChange={setCost}
          testId="edit-holding-cost-input"
        />
        <DialogFooter error={error} saving={saving} onClose={onClose}>
          <button type="submit" disabled={saving} className={SAVE}>
            {saving ? "Saving" : "Save changes"}
          </button>
        </DialogFooter>
      </form>
    </Modal>
  );
}

export function DeleteHoldingDialog({
  holding,
  onClose,
  onSuccess,
}: DialogProps & { holding: Holding }) {
  const { saving, error, run } = useChange(onSuccess);

  const handleDelete = () =>
    run(() =>
      sendChange(
        `/api/investments/holdings/${holding.id}`,
        "DELETE",
        "The holding was not deleted.",
      ),
    );

  return (
    <Modal isOpen onClose={onClose} title={`Delete ${holding.symbol}?`}>
      <p className="text-gray-700 dark:text-slate-300">
        This removes the holding from your Fynvita records. It does not sell
        anything.
      </p>
      <DialogFooter error={error} saving={saving} onClose={onClose}>
        <button
          type="button"
          onClick={() => void handleDelete()}
          disabled={saving}
          className={DELETE}
        >
          {saving ? "Deleting" : "Delete holding"}
        </button>
      </DialogFooter>
    </Modal>
  );
}
