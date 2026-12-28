"use client";

import type { ReactNode } from "react";
import {
  Field,
  SECONDARY_BUTTON_CLASS,
} from "@/components/credit/ScreenParts";
import { rowLabel, type CardRow } from "./useCardRows";

interface CardRowFieldsProps {
  row: CardRow;
  index: number;
  onChange: (change: Partial<Omit<CardRow, "id">>) => void;
  onRemove: () => void;
  /** Extra field, such as the statement date. */
  children?: ReactNode;
}

export function CardRowFields({
  row,
  index,
  onChange,
  onRemove,
  children,
}: CardRowFieldsProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-start">
      <Field
        label="Card name"
        value={row.name}
        onChange={(name) => onChange({ name })}
      />
      <Field
        label="Balance ($)"
        type="number"
        min={0}
        value={row.balance}
        onChange={(balance) => onChange({ balance })}
      />
      <Field
        label="Credit limit ($)"
        type="number"
        min={0}
        value={row.limit}
        onChange={(limit) => onChange({ limit })}
      />
      {children}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${rowLabel(row, index)}`}
        className={`lg:mt-6 ${SECONDARY_BUTTON_CLASS}`}
      >
        Remove
      </button>
    </div>
  );
}
