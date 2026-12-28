/**
 * Editable card rows, started from the reader's own open cards on file.
 *
 * Statement dates are not in the credit file, so they always start blank. When
 * there are no cards on file, the reader gets one empty row, never an example.
 */

"use client";

import { useMemo, useState } from "react";
import { useCreditAccounts } from "@/hooks/useCreditAccounts";
import { parseAmount } from "@/components/credit/ScreenParts";
import type { CardFigures } from "./card-plan";

export interface CardRow {
  id: string;
  name: string;
  balance: string;
  limit: string;
  statementDay: string;
}

const blankRow = (id: string): CardRow => ({
  id,
  name: "",
  balance: "",
  limit: "",
  statementDay: "",
});

export function useCardRows() {
  const { accounts, loading, error } = useCreditAccounts();
  const [edited, setEdited] = useState<CardRow[] | null>(null);
  const [nextId, setNextId] = useState(1);

  const onFile = useMemo(
    () =>
      accounts
        .filter((a) => a.closedDate === null && (a.creditLimit ?? 0) > 0)
        .map((a) => ({
          ...blankRow(a.id),
          name: a.creditorName,
          balance: String(a.balance),
          limit: String(a.creditLimit),
        })),
    [accounts],
  );
  const rows = edited ?? (onFile.length > 0 ? onFile : [blankRow("new-0")]);

  return {
    rows,
    loading,
    error,
    fromFile: edited === null && onFile.length > 0,
    add: () => {
      setEdited([...rows, blankRow(`new-${nextId}`)]);
      setNextId(nextId + 1);
    },
    update: (id: string, change: Partial<Omit<CardRow, "id">>) =>
      setEdited(rows.map((r) => (r.id === id ? { ...r, ...change } : r))),
    remove: (id: string) => setEdited(rows.filter((r) => r.id !== id)),
  };
}

export const rowLabel = (row: CardRow, index: number): string =>
  row.name.trim() || `Card ${index + 1}`;

/** The row as numbers, or null until it has both a balance and a limit. */
export function toFigures(row: CardRow, index: number): CardFigures | null {
  const balance = parseAmount(row.balance);
  const limit = parseAmount(row.limit);
  if (balance === null || limit === null || limit === 0) return null;
  return { name: rowLabel(row, index), balance, limit };
}
