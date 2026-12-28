import Link from "next/link";
import type { Metadata } from "next";
import ProductPage from "@/components/landing/ProductPage";

export const metadata: Metadata = {
  title: "Investing | Fynvita",
  description:
    "Review your portfolio, research stocks and practice trading with simulated money.",
};

const tools = [
  {
    title: "Portfolio view",
    body: "Your holdings, how they are spread across asset types and sectors, and how they have changed.",
  },
  {
    title: "Stock research",
    body: "Company figures, technical indicators and news sentiment for a stock, with an AI summary.",
  },
  {
    title: "Watchlist",
    body: "Keep the stocks you follow in one list.",
  },
  {
    title: "Paper trading",
    body: "Practice placing orders with simulated money. No real trade is made.",
  },
  {
    title: "Backtests",
    body: "Run a strategy against past prices to see how it would have behaved.",
  },
];

const steps = [
  {
    title: "Add your holdings",
    body: "Link an investment account or enter positions by hand.",
  },
  {
    title: "Look at the mix",
    body: "See where you are concentrated and how much sits in each type of asset.",
  },
  {
    title: "Practice first",
    body: "Try an idea in paper trading before you do anything with real money elsewhere.",
  },
];

const limits = [
  "You cannot place real trades in Fynvita. Paper trading uses simulated money and simulated fills.",
  "AI summaries can be wrong. They are educational, not a recommendation to buy or sell.",
  "Investments can lose value, and past results do not predict future ones.",
];

export default function InvestPage() {
  return (
    <ProductPage
      area="Investing"
      headline="Understand what you own before you buy more."
      intro="Review your portfolio, research a stock in plain language, and practice with simulated money."
      toolsHeading="Investing tools"
      tools={tools}
      stepsHeading="How it works"
      steps={steps}
      limits={limits}
      closing="Learn how it works with simulated money first."
    >
      <section className="border-y border-gray-200 bg-gray-50 px-6 py-8 dark:border-slate-700 dark:bg-slate-800/50">
        <p className="mx-auto max-w-[980px] text-gray-700 dark:text-slate-300">
          Want to look around first?{" "}
          <Link
            href="/demo/asset-allocation"
            className="font-semibold text-emerald-700 underline underline-offset-2 dark:text-emerald-400"
          >
            Open a sample portfolio
          </Link>
          . It uses made-up holdings, and you need to sign in.
        </p>
      </section>
    </ProductPage>
  );
}
