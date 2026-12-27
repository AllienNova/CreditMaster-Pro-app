/**
 * Admin Subscriptions API
 *
 * Lists subscriptions for the admin dashboard.
 * SECURITY: Requires admin authentication
 *
 * There is deliberately no cancel here. The DELETE this route had wrote
 * "canceled" to the row without telling Stripe: the customer kept paying, the
 * dashboard said otherwise, and the next subscription event put the row back.
 * Admins cancel in the Stripe Dashboard; the subscription sync (ADR-0016)
 * records the result.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { withRole } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import { lookupPlanByPriceId } from "@/lib/payment/plan-lookup";

export const GET = withRole(
  "admin",
  async (_request: NextRequest, _user: AuthedUser) => {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseServiceKey) {
      return NextResponse.json(
        { error: "Database not configured" },
        { status: 503 },
      );
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    try {
    // Fetch subscriptions with user data
    const { data: subscriptions, error } = await supabase
      // idor-audit: cross-user — platform-wide admin report; spans users by definition and the route is gated by withRole("admin")
      .from("subscriptions")
      .select(
        `
        *,
        profiles:user_id (
          id,
          full_name
        )
      `,
      )
      .order("created_at", { ascending: false });

    if (error) {
      // AdminSubscriptionsRoute error: Failed to fetch subscriptions
      return NextResponse.json(
        { error: "Failed to fetch subscriptions" },
        { status: 500 },
      );
    }

    // Get auth users to merge email data
    const { data: authUsers } = await supabase.auth.admin.listUsers();

    // Enrich with email and the plan the price ID names
    const enrichedSubscriptions = subscriptions?.map((sub) => {
      const authUser = authUsers?.users?.find((u) => u.id === sub.user_id);
      const plan = lookupPlanByPriceId(sub.stripe_price_id);
      return {
        ...sub,
        user_email: authUser?.email || "Unknown",
        // null, not "free": an unrecognised price ID is a provisioning gap to
        // show, never a silent downgrade (the bug FND-018 recorded).
        tier: plan?.tier ?? null,
        plan_name: plan?.name ?? null,
        monthly_list_price: plan?.monthlyListPrice ?? null,
      };
    });

    return NextResponse.json({
      subscriptions: enrichedSubscriptions || [],
      total: subscriptions?.length || 0,
    });
    } catch (_error) {
      // AdminSubscriptionsRoute error: Admin subscriptions operation failed
      void _error;
      return NextResponse.json(
        { error: "Internal server error" },
        { status: 500 },
      );
    }
  },
);
