"use client";

/**
 * Balances of linked investment accounts. Gains and asset mix are not shown:
 * the accounts API has balances only. Holdings the person entered, with real
 * cost basis and gains, live on /investments/holdings.
 */

import Link from "next/link";
import type { PlaidAccount } from "@/lib/financial/plaid-service";
import { AccountRows, StatTile } from "./AccountRows";
import {
  ACTION_CLASS,
  EmptyPanel,
  LoadError,
  LoadingPanel,
  formatUsd,
} from "./LoadStates";
import { fetchJson, useLoad } from "./useLoad";

const loadInvestmentAccounts = async (): Promise<PlaidAccount[]> => {
  const { data } = await fetchJson<{ data: PlaidAccount[] }>(
    "/api/financial/accounts",
  );
  return data.filter((a) => a.accountType === "investment");
};

export default function InvestmentPortfolio() {
  const { data, loading, failed, reload } = useLoad(loadInvestmentAccounts);

  if (loading) return <LoadingPanel label="Loading your investments" />;
  if (failed || !data) {
    return (
      <LoadError
        message="We could not load your investment accounts."
        onRetry={() => void reload()}
      />
    );
  }

  if (data.length === 0) {
    return (
      <EmptyPanel title="No investment accounts">
        <p className="text-gray-600 dark:text-slate-300 mb-4">
          Link a brokerage or retirement account to see its balance here.
        </p>
        <Link href="/financial/accounts" className={ACTION_CLASS}>
          Link an account
        </Link>
      </EmptyPanel>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <StatTile
          label="Total balance"
          value={formatUsd(data.reduce((sum, a) => sum + a.currentBalance, 0))}
        />
        <StatTile label="Accounts" value={String(data.length)} />
      </div>
      <AccountRows title="Investment accounts" accounts={data} />
      <section className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
          Gains and asset mix
        </h2>
        <p className="text-gray-600 dark:text-slate-300 mb-4">
          Linked accounts report a balance, not what you paid. Add your holdings
          with their cost to see gains.
        </p>
        <Link href="/investments/holdings" className={ACTION_CLASS}>
          Open holdings
        </Link>
      </section>
    </div>
  );
}
