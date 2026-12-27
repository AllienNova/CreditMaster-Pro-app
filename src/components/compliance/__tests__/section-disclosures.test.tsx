/**
 * Each section's layout carries the disclosure that fits what it shows.
 * /ai-strategies (student-loan repayment strategies) carried the trading
 * notice ("Paper trading uses simulated money...") until 2026-10-23.
 */
import React from "react";
import { render, screen } from "@testing-library/react";
import AiStrategiesLayout from "@/app/ai-strategies/layout";
import ChatLayout from "@/app/dashboard/chat/layout";
import CreditBuilderLayout from "@/app/credit-builder/layout";
import CreditRepairLayout from "@/app/credit-repair/layout";
import DisputesLayout from "@/app/disputes/layout";
import InvestLayout from "@/app/invest/layout";
import TradingLayout from "@/app/trading/layout";

type SectionLayout = (props: { children: React.ReactNode }) => React.ReactElement;

it.each([
  ["/ai-strategies", AiStrategiesLayout, "advice"],
  ["/dashboard/chat", ChatLayout, "advice"],
  ["/credit-builder", CreditBuilderLayout, "croa"],
  ["/credit-repair", CreditRepairLayout, "croa"],
  ["/disputes", DisputesLayout, "croa"],
  ["/invest", InvestLayout, "investing"],
  ["/trading", TradingLayout, "trading"],
] as const)("%s carries the %s disclosure", (_section, Layout, variant) => {
  const SectionLayout = Layout as SectionLayout;
  render(
    <SectionLayout>
      <p>page body</p>
    </SectionLayout>,
  );

  expect(screen.getByRole("note")).toHaveAttribute("data-disclosure", variant);
});
