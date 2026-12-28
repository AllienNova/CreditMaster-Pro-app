"use client";

import { useState, type FormEvent } from "react";
import { Modal } from "@/components/ui";
import {
  BODY_CLASS,
  Field,
  PRIMARY_BUTTON_CLASS,
} from "@/components/credit/ScreenParts";

type Side = "buy" | "sell";
type OrderType = "market" | "limit";

interface OrderEntryModalProps {
  onClose: () => void;
  onCreated: () => void;
}

/** The parts of a refusal the orders route sends; any may be missing. */
interface Refusal {
  error?: string;
  blockedGates?: Array<{ reason?: string }>;
  validation?: { errors?: Array<{ message?: string }> };
}

const FALLBACK = "The order was not created. Please try again.";

function refusalReasons(body: Refusal): string[] {
  const details = [
    ...(body.blockedGates ?? []).map((gate) => gate.reason),
    ...(body.validation?.errors ?? []).map((issue) => issue.message),
  ].filter((text): text is string => Boolean(text));
  if (details.length > 0) return details;
  return [body.error ?? FALLBACK];
}

const optionalNumber = (value: string) =>
  value === "" ? undefined : Number(value);

function Choice<T extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-medium text-gray-700 dark:text-slate-200">
        {legend}
      </legend>
      <div className="mt-1 grid grid-cols-2 gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-gray-300 px-3 text-sm text-gray-900 has-[:checked]:border-emerald-700 has-[:checked]:bg-emerald-50 dark:border-slate-600 dark:text-white dark:has-[:checked]:border-emerald-500 dark:has-[:checked]:bg-emerald-950"
          >
            <input
              type="radio"
              name={legend}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="accent-emerald-700"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function OrderEntryModal({
  onClose,
  onCreated,
}: OrderEntryModalProps) {
  const [symbol, setSymbol] = useState("");
  const [side, setSide] = useState<Side>("buy");
  const [type, setType] = useState<OrderType>("limit");
  const [quantity, setQuantity] = useState("");
  const [limitPrice, setLimitPrice] = useState("");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [saving, setSaving] = useState(false);
  const [reasons, setReasons] = useState<string[]>([]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setReasons([]);
    try {
      const response = await fetch("/api/trading/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          symbol: symbol.trim().toUpperCase(),
          side,
          type,
          quantity: Number(quantity),
          limitPrice: type === "limit" ? Number(limitPrice) : undefined,
          stopLossPrice: optionalNumber(stopLoss),
          takeProfitPrice: optionalNumber(takeProfit),
          timeInForce: "day",
        }),
      });
      if (response.ok) {
        onCreated();
        onClose();
        return;
      }
      const body = (await response.json().catch(() => ({}))) as Refusal;
      setReasons(refusalReasons(body));
    } catch {
      setReasons([
        "We could not reach the server, so we do not know if the order was created. Check your orders before you try again.",
      ]);
    }
    setSaving(false);
  };

  return (
    <Modal isOpen onClose={onClose} title="New order">
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className={BODY_CLASS}>
          A new order is saved as pending. This form does not send it to a
          broker.
        </p>
        <Field label="Symbol" value={symbol} onChange={setSymbol} required />
        <Choice
          legend="Side"
          value={side}
          onChange={setSide}
          options={[
            { value: "buy", label: "Buy" },
            { value: "sell", label: "Sell" },
          ]}
        />
        <Choice
          legend="Order type"
          value={type}
          onChange={setType}
          options={[
            { value: "limit", label: "Limit" },
            { value: "market", label: "Market" },
          ]}
        />
        <Field
          label="Shares"
          type="number"
          min={1}
          value={quantity}
          onChange={setQuantity}
          required
        />
        {type === "limit" && (
          <Field
            label="Limit price"
            type="number"
            step="0.01"
            min={0.01}
            value={limitPrice}
            onChange={setLimitPrice}
            required
          />
        )}
        <Field
          label="Stop loss (optional)"
          type="number"
          step="0.01"
          min={0.01}
          value={stopLoss}
          onChange={setStopLoss}
        />
        <Field
          label="Take profit (optional)"
          type="number"
          step="0.01"
          min={0.01}
          value={takeProfit}
          onChange={setTakeProfit}
        />
        {reasons.length > 0 && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
          >
            {reasons.map((reason) => (
              <p key={reason}>{reason}</p>
            ))}
          </div>
        )}
        <button
          type="submit"
          disabled={saving}
          className={`w-full ${PRIMARY_BUTTON_CLASS}`}
        >
          {saving ? "Creating order" : `Create ${side} order`}
        </button>
      </form>
    </Modal>
  );
}
