/**
 * Individual Budget API Routes
 *
 * GET /api/financial/budgets/[id] - Get a specific budget
 * PATCH /api/financial/budgets/[id] - Update a budget
 * DELETE /api/financial/budgets/[id] - Delete a budget
 */

import { NextRequest, NextResponse } from "next/server";
import { budgetService } from "@/lib/financial/budget-service";
import { withPermission } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import {
  updateBudgetSchema,
  budgetValidationError,
} from "@/lib/financial/budget-validation";

/**
 * GET /api/financial/budgets/[id]
 * Get a specific budget by ID
 */
export const GET = withPermission(
  "financial:read",
  async (request: NextRequest, user: AuthedUser) => {
    try {
      const userId = user.id;
      const budgetId = request.nextUrl.pathname.split("/").pop() as string;

      const budget = await budgetService.getBudgetById(budgetId, userId);

      if (!budget) {
        return NextResponse.json(
          { error: "Budget not found" },
          { status: 404 },
        );
      }

      return NextResponse.json({
        success: true,
        data: budget,
      });
    } catch (_error) {
      // BudgetsRoute error: Failed to fetch budget
      return NextResponse.json(
        {
          error: "Failed to fetch budget",
          message: _error instanceof Error ? _error.message : "Unknown error",
        },
        { status: 500 },
      );
    }
  },
);

/**
 * PATCH /api/financial/budgets/[id]
 * Update a budget
 */
export const PATCH = withPermission(
  // Editing an existing budget is a write, not a create. `create_budgets` is
  // premium-only (rbac.ts), so this 403'd for every `user`-role account.
  "financial:write",
  async (request: NextRequest, user: AuthedUser) => {
    try {
      const userId = user.id;
      const budgetId = request.nextUrl.pathname.split("/").pop() as string;

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return NextResponse.json(
          { error: "Invalid JSON body" },
          { status: 400 },
        );
      }
      const parsed = updateBudgetSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(budgetValidationError(parsed.error, body), {
          status: 400,
        });
      }
      const updates = parsed.data;
      const budget = await budgetService.updateBudget(
        budgetId,
        userId,
        updates,
      );

      if (!budget) {
        return NextResponse.json(
          { error: "Budget not found" },
          { status: 404 },
        );
      }

      return NextResponse.json({
        success: true,
        data: budget,
        message: "Budget updated successfully",
      });
    } catch (_error) {
      // BudgetsRoute error: Failed to update budget
      return NextResponse.json(
        {
          error: "Failed to update budget",
          message: _error instanceof Error ? _error.message : "Unknown error",
        },
        { status: 500 },
      );
    }
  },
);

/**
 * DELETE /api/financial/budgets/[id]
 * Delete a budget
 */
export const DELETE = withPermission(
  // Deleting your own budget must not be paywalled behind the premium create
  // permission — a downgraded user could otherwise never remove their own data.
  "financial:write",
  async (request: NextRequest, user: AuthedUser) => {
    try {
      const userId = user.id;
      const budgetId = request.nextUrl.pathname.split("/").pop() as string;

      const success = await budgetService.deleteBudget(budgetId, userId);

      if (!success) {
        return NextResponse.json(
          { error: "Budget not found" },
          { status: 404 },
        );
      }

      return NextResponse.json({
        success: true,
        message: "Budget deleted successfully",
      });
    } catch (_error) {
      // BudgetsRoute error: Failed to delete budget
      return NextResponse.json(
        {
          error: "Failed to delete budget",
          message: _error instanceof Error ? _error.message : "Unknown error",
        },
        { status: 500 },
      );
    }
  },
);
