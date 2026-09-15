/**
 * Budget API Routes
 *
 * GET /api/financial/budgets - List all budgets for user
 * POST /api/financial/budgets - Create a new budget
 *
 * Uses the new withPermission guard for consistent authentication.
 */

import { NextRequest, NextResponse } from "next/server";
import { budgetService } from "@/lib/financial/budget-service";
import { withPermission } from "@/lib/auth/api-guard";
import { JWTUser } from "@/lib/auth/jwt-validation";
import type { BudgetCategoryValue } from "@/lib/financial/types/budget.types";
import {
  createBudgetSchema,
  budgetValidationError,
} from "@/lib/financial/budget-validation";

/**
 * GET /api/financial/budgets
 * List all budgets for the authenticated user
 * Requires: financial:read permission
 */
export const GET = withPermission(
  "financial:read",
  async (request: NextRequest, user: JWTUser) => {
    try {
      // Parse query parameters
      const { searchParams } = new URL(request.url);
      const activeOnly = searchParams.get("activeOnly") === "true";
      const category = searchParams.get(
        "category",
      ) as BudgetCategoryValue | null;

      const budgets = await budgetService.getBudgetsByUser(user.id, {
        activeOnly,
        category: category || undefined,
      });

      return NextResponse.json({
        success: true,
        data: budgets,
        count: budgets.length,
      });
    } catch (_error) {
      // BudgetsRoute error: Failed to fetch budgets
      return NextResponse.json(
        {
          error: "Failed to fetch budgets",
          message: _error instanceof Error ? _error.message : "Unknown error",
        },
        { status: 500 },
      );
    }
  },
);

/**
 * POST /api/financial/budgets
 * Create a new budget
 * Requires: financial:create_budgets permission
 */
export const POST = withPermission(
  "financial:create_budgets",
  async (request: NextRequest, user: JWTUser) => {
    try {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return NextResponse.json(
          { error: "Invalid JSON body" },
          { status: 400 },
        );
      }
      const parsed = createBudgetSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          budgetValidationError(parsed.error, body, true),
          { status: 400 },
        );
      }
      const input = { ...parsed.data, userId: user.id };
      const budget = await budgetService.createBudget(input);

      return NextResponse.json(
        {
          success: true,
          data: budget,
          message: "Budget created successfully",
        },
        { status: 201 },
      );
    } catch (_error) {
      // BudgetsRoute error: Failed to create budget
      return NextResponse.json(
        {
          error: "Failed to create budget",
          message: _error instanceof Error ? _error.message : "Unknown error",
        },
        { status: 500 },
      );
    }
  },
);
