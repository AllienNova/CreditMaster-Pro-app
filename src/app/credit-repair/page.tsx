/**
 * Credit repair hub: the reader's plan, what is worth checking on their
 * reports, and links to each tool.
 */

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import CreditRepairDashboard from "@/components/credit-repair/CreditRepairDashboard";
import AICreditRepairStrategy from "@/components/credit-repair/AICreditRepairStrategy";
import { ToolLinks } from "@/components/credit/ScreenParts";

// Force dynamic rendering
export const dynamic = "force-dynamic";

const TOOLS = [
  {
    href: "/disputes",
    icon: "document-text",
    title: "Disputes",
    description: "Write letters about items that are wrong",
  },
  {
    href: "/credit-repair/cards",
    icon: "credit-card",
    title: "Card utilization",
    description: "Plan how to pay cards down",
  },
  {
    href: "/credit-repair/payments",
    icon: "calendar",
    title: "Payment timing",
    description: "Find the date to pay each card by",
  },
  {
    href: "/credit-repair/goodwill",
    icon: "envelope",
    title: "Goodwill letters",
    description: "Ask a creditor to remove a late payment",
  },
  {
    href: "/credit-repair/negotiate",
    icon: "phone",
    title: "Pay-for-delete",
    description: "Prepare to talk to a collection agency",
  },
  {
    href: "/credit-repair/inquiries",
    icon: "shield",
    title: "Inquiry disputes",
    description: "Challenge inquiries you did not authorize",
  },
  {
    href: "/credit-repair/building",
    icon: "chart-bar",
    title: "Credit building",
    description: "Compare ways to build credit",
  },
];

export default function CreditRepairPage() {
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
          Loading credit repair...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900">
      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
            Credit repair
          </h1>
          <p className="mt-2 max-w-2xl text-gray-600 dark:text-slate-300">
            Check your reports, dispute what is wrong and plan what to fix next.
          </p>
        </div>

        <div className="space-y-8">
          <AICreditRepairStrategy />
          <CreditRepairDashboard />
          <section>
            <h2 className="mb-4 text-xl font-semibold text-gray-900 dark:text-white">
              Tools
            </h2>
            <ToolLinks tools={TOOLS} />
          </section>
        </div>
      </div>
    </div>
  );
}
