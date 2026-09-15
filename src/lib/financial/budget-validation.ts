import { z } from "zod";
import { BUDGET_CATEGORIES } from "@/lib/financial/types/budget.types";
import type { BudgetCategoryValue } from "@/lib/financial/types/budget.types";

export const VALID_BUDGET_PERIODS = [
  "weekly",
  "biweekly",
  "monthly",
  "quarterly",
  "yearly",
] as const;

const budgetFields = {
  name: z.string().trim().min(1).max(200),
  // PostgreSQL stores budget amounts as DECIMAL(15, 2).
  budgetedAmount: z
    .number()
    .finite()
    .positive()
    .max(9999999999999.99)
    .refine((value) => Number(value.toFixed(2)) === value),
  period: z.enum(VALID_BUDGET_PERIODS),
  rolloverEnabled: z.boolean().optional(),
  alertThreshold: z.number().int().min(0).max(100).optional(),
};

export const createBudgetSchema = z.object({
  ...budgetFields,
  category: z.custom<BudgetCategoryValue>(
    (value) =>
      typeof value === "string" &&
      Object.values(BUDGET_CATEGORIES).some((category) => category === value),
  ),
});

export const updateBudgetSchema = z
  .object({
    ...budgetFields,
    isActive: z.boolean().optional(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one editable field is required",
  });

/** Keep the API's existing field errors while sharing strict payload validation. */
export function budgetValidationError(
  error: z.ZodError,
  body: unknown,
  creating = false,
) {
  if (
    creating &&
    body !== null &&
    typeof body === "object" &&
    !Array.isArray(body)
  ) {
    const fields = body as Record<string, unknown>;
    const required = ["name", "category", "budgetedAmount", "period"];
    if (required.some((field) => fields[field] === undefined)) {
      return { error: "Missing required fields", required };
    }
  }
  const field = error.issues[0]?.path[0];
  switch (field) {
    case "category":
      return {
        error: "Invalid category",
        validCategories: Object.values(BUDGET_CATEGORIES),
      };
    case "period":
      return { error: "Invalid period", validPeriods: VALID_BUDGET_PERIODS };
    case "budgetedAmount":
      return { error: "Budget amount must be a positive number" };
    case "alertThreshold":
      return { error: "Alert threshold must be between 0 and 100" };
    case "name":
      return { error: "Budget name must contain between 1 and 200 characters" };
    case "rolloverEnabled":
    case "isActive":
      return { error: `${field} must be a boolean` };
    default:
      return {
        error: "Invalid budget payload",
        message: "Provide an object with at least one editable budget field",
      };
  }
}
