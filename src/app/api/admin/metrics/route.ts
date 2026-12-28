import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { withRole } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import { lookupPlanByPriceId } from "@/lib/payment/plan-lookup";

/**
 * What an active subscription brings in per month, in cents: the monthly list
 * price the admin subscriptions list shows for the same price ID (a twelfth of
 * an annual plan). A price the catalogue does not know throws, as in
 * admin/stats: leaving it out would understate MRR with a plausible number.
 */
function monthlyCents(stripePriceId: string): number {
  const plan = lookupPlanByPriceId(stripePriceId);
  if (!plan) {
    throw new Error(
      `An active subscription bills a price the catalogue does not know: ${stripePriceId}`,
    );
  }
  // money-audit: dollars-to-cents — monthlyListPrice is in dollars (29.99);
  // Math.round removes the float error before any summing.
  return Math.round(plan.monthlyListPrice * 100);
}

function getSupabaseClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

export const GET = withRole(
  "admin",
  async (request: NextRequest, _user: AuthedUser) => {
    const supabase = getSupabaseClient();
    try {
    const { searchParams } = new URL(request.url);
    const period = searchParams.get("period") || "30d";

    // Get date range
    const now = new Date();
    const startDate = new Date();
    switch (period) {
      case "7d":
        startDate.setDate(now.getDate() - 7);
        break;
      case "30d":
        startDate.setDate(now.getDate() - 30);
        break;
      case "90d":
        startDate.setDate(now.getDate() - 90);
        break;
      default:
        startDate.setDate(now.getDate() - 30);
    }

    // Fetch metrics in parallel
    const [usersResult, disputesResult, subscriptionsResult, revenueResult] =
      await Promise.all([
        supabase.from("profiles").select("id, created_at", { count: "exact" }),
        supabase
          // idor-audit: cross-user — platform-wide admin report; spans users by definition and the route is gated by withRole("admin")
          .from("disputes")
          .select("id, status, created_at", { count: "exact" }),
        supabase
          // idor-audit: cross-user — platform-wide admin report; spans users by definition and the route is gated by withRole("admin")
          .from("subscriptions")
          // `plan` does NOT exist on subscriptions and was never read here.
          // Selecting it errored the entire query, so activeSubscriptions and
          // mrr were both structurally zero — the same failure this route had
          // on revenue. Found by scripts/audit-phantom-columns.js. `amount`
          // was the subscription tracker's column, null on every Stripe row,
          // so MRR read 0 until it was priced from the catalogue
          // (20261022000300 moved the tracker to its own table).
          .select("id, status, stripe_price_id", { count: "exact" }),
        supabase
          // Renamed from `payments` in 20260801000000 (ADR-0011): `payments`
          // now belongs to payment-router and holds provider-agnostic payment
          // attempts. Subscription revenue lives here, in settled invoices.
          // idor-audit: cross-user — platform-wide admin report; spans users by definition and the route is gated by withRole("admin")
          .from("subscription_invoices")
          .select("amount_cents, paid_at")
          .gte("paid_at", startDate.toISOString()),
      ]);

    // Revenue must never be silently reported as zero. Until
    // 20260731000020_payments_revenue_ledger.sql this route queried a table
    // that no migration created; PostgREST RESOLVES an {error} rather than
    // throwing, and the `|| 0` below turned that into a confident "$0 revenue"
    // on the admin dashboard. A broken query and a genuinely empty period must
    // not look identical to an operator.
    if (revenueResult.error) {
      throw new Error(
        `Failed to load revenue from subscription_invoices ledger: ${revenueResult.error.message}`,
      );
    }

    // Same rule for users, disputes and subscribers.
    if (usersResult.error) {
      throw new Error(`Failed to load users: ${usersResult.error.message}`);
    }
    if (disputesResult.error) {
      throw new Error(
        `Failed to load disputes: ${disputesResult.error.message}`,
      );
    }
    if (subscriptionsResult.error) {
      throw new Error(
        `Failed to load subscriptions: ${subscriptionsResult.error.message}`,
      );
    }

    const totalUsers = usersResult.count || 0;
    const totalDisputes = disputesResult.count || 0;
    const active = (subscriptionsResult.data ?? []).filter(
      (s) => s.status === "active",
    );
    const activeSubscriptions = active.length;

    // Summed in cents and divided once, like revenue below.
    const mrrCents = active.reduce(
      (sum, s) => sum + monthlyCents(s.stripe_price_id),
      0,
    );
    const mrr = Math.round(mrrCents) / 100;

    // amount_cents is integer MINOR UNITS (see the migration's header). Sum in
    // cents, divide once at this presentation boundary — never mix the units.
    const revenueCents =
      revenueResult.data?.reduce((sum, p) => sum + (p.amount_cents || 0), 0) ||
      0;
    const revenue = revenueCents / 100;

    const successfulDisputes =
      disputesResult.data?.filter((d) => d.status === "resolved").length || 0;
    const disputeSuccessRate =
      totalDisputes > 0
        ? ((successfulDisputes / totalDisputes) * 100).toFixed(1)
        : 0;

    // New users in period
    const newUsers =
      usersResult.data?.filter((u) => new Date(u.created_at) >= startDate)
        .length || 0;

    return NextResponse.json({
      metrics: {
        totalUsers,
        newUsers,
        totalDisputes,
        successfulDisputes,
        disputeSuccessRate: `${disputeSuccessRate}%`,
        activeSubscriptions,
        mrr,
        revenue,
        period,
      },
      trends: {
        users: generateTrendData(
          usersResult.data || [],
          startDate,
          "created_at",
        ),
        disputes: generateTrendData(
          disputesResult.data || [],
          startDate,
          "created_at",
        ),
        // Normalised to dollars here so the trend series carries the same unit
        // as the `revenue` total above. Mixing cents and dollars across two
        // fields of one response is how the prior unit bugs happened.
        revenue: generateTrendData(
          (revenueResult.data || []).map((p) => ({
            paid_at: p.paid_at,
            amount: (p.amount_cents || 0) / 100,
          })),
          startDate,
          "paid_at",
          "amount",
        ),
      },
    });
    } catch (_error) {
      // Error silently caught
      return NextResponse.json(
        { error: "Failed to fetch metrics" },
        { status: 500 },
      );
    }
  },
);

interface TrendDataItem {
  [key: string]: string | number | undefined;
}

function generateTrendData(
  data: TrendDataItem[],
  startDate: Date,
  dateField: string,
  valueField?: string,
) {
  const days: { [key: string]: number } = {};
  const now = new Date();

  // Initialize days
  for (let d = new Date(startDate); d <= now; d.setDate(d.getDate() + 1)) {
    const key = d.toISOString().split("T")[0];
    days[key] = 0;
  }

  // Populate data
  data.forEach((item) => {
    const dateValue = item[dateField];
    if (typeof dateValue === "string") {
      const date = new Date(dateValue).toISOString().split("T")[0];
      if (days[date] !== undefined) {
        const value = valueField ? item[valueField] : undefined;
        days[date] += typeof value === "number" ? value : 1;
      }
    }
  });

  return Object.entries(days).map(([date, value]) => ({ date, value }));
}
