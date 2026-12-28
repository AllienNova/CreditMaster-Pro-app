"use client";

/**
 * Balances of linked credit and loan accounts. Interest rates, minimum payments
 * and due dates are not in the accounts API, so no payoff plan is computed
 * here; the planner on /financial/debt takes them from the person.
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

const loadDebtAccounts = async (): Promise<PlaidAccount[]> => {
  const { data } = await fetchJson<{ data: PlaidAccount[] }>(
    "/api/financial/accounts",
  );
  return data.filter(
    (a) => a.accountType === "credit" || a.accountType === "loan",
  );
};

export default function DebtManagement() {
  const { data, loading, failed, reload } = useLoad(loadDebtAccounts);

  if (loading) return <LoadingPanel label="Loading your debts" />;
  if (failed || !data) {
    return (
      <LoadError
        message="We could not load your debts."
        onRetry={() => void reload()}
      />
    );
  }

  if (data.length === 0) {
    return (
      <EmptyPanel title="No linked debts">
        <p className="text-gray-600 dark:text-slate-300 mb-4">
          None of your linked accounts is a credit card or loan.
        </p>
        <Link href="/financial/debt" className={ACTION_CLASS}>
          Add a debt by hand
        </Link>
      </EmptyPanel>
    );
  }

  return (
    <div className="space-y-6">
      <StatTile
        label="Total debt"
        value={formatUsd(
          data.reduce((sum, a) => sum + Math.abs(a.currentBalance), 0),
        )}
        note="Linked credit and loan accounts"
      />
      <AccountRows title="Debts" accounts={data} />
      <Link href="/financial/debt" className={ACTION_CLASS}>
        Plan a payoff
      </Link>
    </div>
  );
}
