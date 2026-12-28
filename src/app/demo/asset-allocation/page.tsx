import Link from "next/link";
import AssetAllocationPanel from "@/components/investments/allocation/AssetAllocationPanel";
import type {
  AssetClass,
  Portfolio,
  PortfolioHolding,
} from "@/lib/investments/types/investment.types";

export const metadata = {
  title: "Asset allocation example | Fynvita",
  description:
    "See how the asset allocation tool works on a made-up portfolio.",
};

const SAMPLE_DATE = new Date("2024-01-02");

/** Made-up holdings. The page labels them as an example wherever they show. */
const SAMPLE_POSITIONS: {
  symbol: string;
  assetClass: AssetClass;
  sector: string;
  quantity: number;
  cost: number;
  price: number;
}[] = [
  {
    symbol: "AAPL",
    assetClass: "stock",
    sector: "Technology",
    quantity: 50,
    cost: 150,
    price: 180,
  },
  {
    symbol: "MSFT",
    assetClass: "stock",
    sector: "Technology",
    quantity: 25,
    cost: 300,
    price: 350,
  },
  {
    symbol: "AGG",
    assetClass: "bonds",
    sector: "Fixed Income",
    quantity: 100,
    cost: 105,
    price: 108,
  },
  {
    symbol: "VNQ",
    assetClass: "etf",
    sector: "Real Estate",
    quantity: 30,
    cost: 90,
    price: 95,
  },
  {
    symbol: "GLD",
    assetClass: "commodities",
    sector: "Commodities",
    quantity: 10,
    cost: 180,
    price: 185,
  },
];

function buildSamplePortfolio(): Portfolio {
  const totalValue = SAMPLE_POSITIONS.reduce(
    (sum, p) => sum + p.quantity * p.price,
    0,
  );
  const totalCost = SAMPLE_POSITIONS.reduce(
    (sum, p) => sum + p.quantity * p.cost,
    0,
  );

  const holdings: PortfolioHolding[] = SAMPLE_POSITIONS.map((p) => ({
    id: `sample-${p.symbol}`,
    userId: "sample",
    symbol: p.symbol,
    assetClass: p.assetClass,
    quantity: p.quantity,
    avgCostBasis: p.cost,
    currentPrice: p.price,
    marketValue: p.quantity * p.price,
    unrealizedGain: p.quantity * (p.price - p.cost),
    unrealizedGainPercent: ((p.price - p.cost) / p.cost) * 100,
    realizedGain: 0,
    weight: (p.quantity * p.price) / totalValue,
    sector: p.sector,
    purchaseDate: SAMPLE_DATE,
    lastUpdated: SAMPLE_DATE,
  }));

  const valueWhere = (test: (h: PortfolioHolding) => boolean) =>
    holdings.filter(test).reduce((sum, h) => sum + h.marketValue, 0);
  const classes = [...new Set(holdings.map((h) => h.assetClass))];
  const sectors = [...new Set(SAMPLE_POSITIONS.map((p) => p.sector))];

  return {
    id: "sample",
    userId: "sample",
    name: "Example portfolio",
    holdings,
    totalValue,
    totalCost,
    totalGain: totalValue - totalCost,
    totalGainPercent: ((totalValue - totalCost) / totalCost) * 100,
    dayChange: 0,
    dayChangePercent: 0,
    cashBalance: 0,
    assetAllocation: classes.map((assetClass) => {
      const value = valueWhere((h) => h.assetClass === assetClass);
      return { assetClass, value, weight: value / totalValue };
    }),
    sectorAllocation: sectors.map((sector) => {
      const value = valueWhere((h) => h.sector === sector);
      return {
        sector,
        value,
        weight: value / totalValue,
        holdings: holdings
          .filter((h) => h.sector === sector)
          .map((h) => h.symbol),
      };
    }),
    performanceHistory: [],
    createdAt: SAMPLE_DATE,
    updatedAt: SAMPLE_DATE,
  };
}

export default function AssetAllocationDemoPage() {
  return (
    <main className="min-h-screen bg-gray-50 px-4 py-8 dark:bg-slate-900 sm:px-8">
      <div className="mx-auto max-w-7xl">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
          Asset allocation example
        </h1>
        <p className="mt-2 max-w-2xl text-gray-600 dark:text-slate-300">
          See how a mix of stocks, bonds and other holdings compares with a
          model for the risk level you choose.
        </p>
        <p className="my-6 max-w-2xl rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
          This is a made-up portfolio with made-up prices, not yours. The
          results are estimates for learning, not investment advice, and nothing
          here places a trade. You need to be signed in to run the analysis.{" "}
          <Link
            href="/auth/login"
            className="font-medium text-emerald-700 underline dark:text-emerald-300"
          >
            Sign in
          </Link>
        </p>
        <AssetAllocationPanel portfolio={buildSamplePortfolio()} />
      </div>
    </main>
  );
}
