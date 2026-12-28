/**
 * Credit Cards / Utilization Optimizer Page
 *
 * Optimize credit card utilization with:
 * - Multi-card management
 * - Per-card utilization calculation
 * - Overall utilization tracking
 * - Payment optimization algorithm
 */

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import UtilizationOptimizer from "@/components/credit-repair/UtilizationOptimizer";
import { ToolLinks } from "@/components/credit/ScreenParts";
import Link from "next/link";

// Force dynamic rendering
export const dynamic = "force-dynamic";

const RELATED_TOOLS = [
  {
    href: "/disputes",
    icon: "document-text",
    title: "Disputes",
    description: "Challenge items that are wrong",
  },
  {
    href: "/credit-repair/payments",
    icon: "calendar",
    title: "Payment timing",
    description: "Find the date to pay by",
  },
  {
    href: "/credit-repair/building",
    icon: "chart-bar",
    title: "Credit building",
    description: "Compare ways to build credit",
  },
];

export default function CardsPage() {
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const supabase = createClient();

  useEffect(() => {
    const getUser = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        router.push("/auth/login");
        return;
      }

      setLoading(false);
    };

    getUser();
  }, [router, supabase.auth]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-slate-900">
        <p role="status" className="text-gray-600 dark:text-slate-300">
          Loading your cards...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900">
      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Breadcrumb */}
        <div className="mb-6">
          <nav className="flex" aria-label="Breadcrumb">
            <ol className="flex items-center space-x-2 text-sm">
              <li>
                <Link
                  href="/credit-repair"
                  className="text-gray-500 hover:text-gray-700 dark:hover:text-slate-200 dark:text-slate-200"
                >
                  Credit Repair
                </Link>
              </li>
              <li>
                <span aria-hidden="true" className="text-gray-500">/</span>
              </li>
              <li>
                <span className="text-gray-900 dark:text-white font-medium">
                  Cards
                </span>
              </li>
            </ol>
          </nav>
        </div>

        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
            Card utilization
          </h1>
          <p className="mt-2 max-w-2xl text-gray-600 dark:text-slate-300">
            See how to split payments across your cards to lower your utilization. Under 10% on each card and overall is a good target.
          </p>
        </div>

        {/* Utilization Optimizer Component */}
        <UtilizationOptimizer />

        <section className="mt-8 rounded-xl border border-gray-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-800">
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
            How card balances reach your report
          </h2>
          <ul className="mt-4 max-w-3xl list-disc space-y-2 pl-5 text-sm text-gray-600 dark:text-slate-300">
            <li>
              Utilization is your balance divided by your limit. Scores can look
              at each card and at all cards together.
            </li>
            <li>
              Card issuers usually report the balance from the day your
              statement closes, so paying before then can lower what is
              reported.
            </li>
            <li>
              Closing a card removes its limit, which can push utilization up.
            </li>
            <li>
              A higher limit lowers utilization only if you do not spend more.
              Some issuers check your credit when you ask.
            </li>
          </ul>
        </section>

        <section className="mt-8">
          <h2 className="mb-4 text-xl font-semibold text-gray-900 dark:text-white">
            Related tools
          </h2>
          <ToolLinks tools={RELATED_TOOLS} />
        </section>
      </div>
    </div>
  );
}
