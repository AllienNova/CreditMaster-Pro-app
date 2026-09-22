import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { withAuth } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";

/**
 * Append-only log of the caller's own freeze actions.
 *
 * Written by `PUT /api/credit-builder/freeze-status`. Read-only here on
 * purpose: a log the user can edit is not a log they can show a lender.
 *
 * Like the status it accompanies, every row is self-reported (ADR-0013 D2).
 * Nothing in this system observes a bureau's freeze state.
 */

const MAX_EVENTS = 100;

interface EventRow {
  id: string;
  bureau: string;
  action: string;
  duration_days: number | null;
  reason: string | null;
  occurred_at: string;
}

export const GET = withAuth(async (_request: NextRequest, user: AuthedUser) => {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );

    const { data, error } = await supabase
      .from("credit_freeze_events")
      .select("id, bureau, action, duration_days, reason, occurred_at")
      .eq("user_id", user.id)
      .order("occurred_at", { ascending: false })
      .limit(MAX_EVENTS);

    if (error) {
      throw new Error(`Failed to load freeze history: ${error.message}`);
    }

    return NextResponse.json({
      success: true,
      history: ((data ?? []) as EventRow[]).map((row) => ({
        id: row.id,
        bureau: row.bureau,
        action: row.action,
        timestamp: row.occurred_at,
        // Only a temporary lift carries one; the table's CHECK enforces that,
        // so an absent duration here means the action had none, not that it
        // was lost.
        duration: row.duration_days ?? undefined,
        reason: row.reason ?? undefined,
      })),
      selfReported: true,
    });
  } catch (error) {
    console.error("[credit-builder/freeze-history] failed", error);
    return NextResponse.json(
      { success: false, error: "Failed to load freeze history" },
      { status: 500 },
    );
  }
});
