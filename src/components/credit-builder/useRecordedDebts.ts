/** The reader's recorded debts, from GET /api/credit-builder/debts. */

"use client";

import { useCallback, useEffect, useState } from "react";
import type { PayoffDebt } from "@/lib/credit-builder/payoff-planner";

export type RecordedDebts =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; debts: PayoffDebt[] };

const LOAD_FAILED = "Try again in a moment.";
const UNREACHABLE = "We could not reach the debts service.";

const text = (value: unknown, fallback: string): string =>
  typeof value === "string" && value !== "" ? value : fallback;

/** Postgres numerics can arrive as strings. */
const amount = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

function toDebt(row: Record<string, unknown>, index: number): PayoffDebt {
  return {
    id: text(row.id, `debt-${index}`),
    name: text(row.name, text(row.creditorName, "Unnamed debt")),
    type: text(row.type, "other"),
    balance: amount(row.balance),
    minimumPayment: amount(row.minimumPayment),
    apr: amount(row.interestRate),
  };
}

async function readDebts(): Promise<RecordedDebts> {
  try {
    const response = await fetch("/api/credit-builder/debts");
    const body: { debts?: Record<string, unknown>[] } | null = await response
      .json()
      .catch(() => null);
    if (!response.ok || !Array.isArray(body?.debts)) {
      return { status: "error", message: LOAD_FAILED };
    }
    return { status: "ready", debts: body.debts.map(toDebt) };
  } catch {
    return { status: "error", message: UNREACHABLE };
  }
}

export function useRecordedDebts() {
  const [state, setState] = useState<RecordedDebts>({ status: "loading" });

  const reload = useCallback(async () => {
    setState({ status: "loading" });
    setState(await readDebts());
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { state, reload };
}
