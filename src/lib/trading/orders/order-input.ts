import { z } from "zod";
import type { OrderRequest, OrderValidationResult } from "./order-types";

/** The symbol travels into a market data request path, so nothing else passes. */
const SYMBOL_PATTERN = /^[A-Z][A-Z0-9.-]{0,9}$/;

const price = z
  .number({ error: "Enter a price above 0" })
  .positive("Enter a price above 0")
  .optional();

const orderInputSchema = z.object({
  symbol: z
    .string({ error: "Enter a ticker symbol" })
    .trim()
    .toUpperCase()
    .regex(SYMBOL_PATTERN, "Enter a ticker symbol"),
  side: z.enum(["buy", "sell"], { error: "Side must be buy or sell" }),
  quantity: z
    .number({ error: "Quantity must be greater than 0" })
    .positive("Quantity must be greater than 0"),
  type: z
    .enum(["market", "limit", "stop", "stop_limit", "trailing_stop"], {
      error: "Unknown order type",
    })
    .default("limit"),
  limitPrice: price,
  stopPrice: price,
  trailPercent: price,
  trailAmount: price,
  timeInForce: z
    .enum(["day", "gtc", "ioc", "fok", "opg", "cls"], {
      error: "Unknown time in force",
    })
    .default("day"),
  extendedHours: z.boolean().optional(),
  orderClass: z.enum(["simple", "bracket", "oco", "oto"]).optional(),
  takeProfitPrice: price,
  stopLossPrice: price,
  stopLossLimitPrice: price,
  clientOrderId: z.string().max(128).optional(),
  signalId: z.string().max(128).optional(),
  strategyId: z.string().max(128).optional(),
  notes: z.string().max(2000).optional(),
});

export type OrderInputResult =
  | { success: true; order: OrderRequest }
  | { success: false; validation: OrderValidationResult };

/** Reads an order from an untrusted body. Account and risk figures are not among its fields. */
export function parseOrderInput(body: unknown): OrderInputResult {
  const parsed = orderInputSchema.safeParse(body);
  if (parsed.success) return { success: true, order: parsed.data };
  return {
    success: false,
    validation: {
      isValid: false,
      errors: parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
        code: "INVALID_FIELD",
      })),
      warnings: [],
    },
  };
}
