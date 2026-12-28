/**
 * Credit Builder Dashboard
 *
 * The reader's own roadmap, then a link to every credit building tool.
 */

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import AICreditRoadmap from "@/components/credit-builder/AICreditRoadmap";
import {
  HEADING_CLASS,
  PageHeader,
  ToolLinks,
} from "@/components/credit/ScreenParts";

// Force dynamic rendering to prevent build-time prerendering (requires auth)
export const dynamic = "force-dynamic";

export const metadata = {
  title: "Credit Builder | Fynvita",
  description: "Tools for building and checking your credit",
};

const TOOLS = [
  {
    href: "/credit-builder/utilization",
    icon: "credit-card",
    title: "Credit utilization",
    description: "Split a payment across your cards",
  },
  {
    href: "/credit-builder/payments",
    icon: "calendar",
    title: "Payment planner",
    description: "Compare payoff orders for your debts",
  },
  {
    href: "/credit-builder/loan",
    icon: "banknotes",
    title: "Credit builder loans",
    description: "Work out what an offer would cost",
  },
  {
    href: "/credit-builder/secured-card",
    icon: "lock",
    title: "Secured cards",
    description: "Check a deposit and limit before you apply",
  },
  {
    href: "/credit-builder/authorized-user",
    icon: "users",
    title: "Authorized user",
    description: "What to check before you are added",
  },
  {
    href: "/credit-builder/mix",
    icon: "puzzle-piece",
    title: "Credit mix",
    description: "See the kinds of accounts you have",
  },
  {
    href: "/credit-builder/age",
    icon: "clock",
    title: "Credit age",
    description: "See how old your accounts are",
  },
  {
    href: "/credit-builder/goals",
    icon: "target",
    title: "Credit goals",
    description: "See how your recorded scores compare",
  },
  {
    href: "/credit-builder/score-simulator",
    icon: "calculator",
    title: "Score simulator",
    description: "What can move a credit score",
  },
  {
    href: "/credit-builder/goodwill",
    icon: "envelope",
    title: "Goodwill letter",
    description: "Ask a creditor to forgive a late payment",
  },
  {
    href: "/credit-builder/pay-for-delete",
    icon: "chat",
    title: "Pay for delete",
    description: "Scripts for talking to a collector",
  },
  {
    href: "/credit-builder/debt-strategy",
    icon: "scale",
    title: "Debt strategy",
    description: "Compare ways to combine debts",
  },
  {
    href: "/credit-builder/freeze",
    icon: "shield",
    title: "Credit freeze",
    description: "Record a freeze at each bureau",
  },
  {
    href: "/credit-builder/identity-theft",
    icon: "exclamation",
    title: "Identity theft",
    description: "A checklist for recovering",
  },
  {
    href: "/credit-reports",
    icon: "document-chart",
    title: "Credit reports",
    description: "See the reports on your account",
  },
];

export default async function CreditBuilderDashboard() {
  // Cookie-scoped server client, NOT the service-role client.
  //
  // This called getServiceRoleClient() and then auth.getUser(). The service-role
  // client is constructed from a server key and carries no user session, so
  // getUser() returned no user for EVERY visitor and this page redirected all of
  // them to /auth/login — permanently unreachable, for everyone, regardless of
  // whether they were signed in.
  //
  // Found by the route sweep, which flagged /credit-builder as "redirected to
  // login" while holding a valid session.
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect("/auth/login");
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Credit Builder">
        Track the steps you have taken, and find a tool for the next one.
      </PageHeader>
      <AICreditRoadmap />
      <section className="mt-8">
        <h2 className={`mb-4 ${HEADING_CLASS}`}>Credit tools</h2>
        <ToolLinks tools={TOOLS} />
      </section>
    </div>
  );
}
