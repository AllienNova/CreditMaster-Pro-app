"use client";

import { useState, useEffect, useCallback } from "react";
import { PlaidAccount, PlaidTransaction } from "@/lib/financial/plaid-service";
import { useAuth } from "@/hooks/useAuth";
import { formatSyncTime, toCalendarDate } from "./calendarDate";
import { LoadError } from "./LoadStates";

interface AccountDetailsModalProps {
  account: PlaidAccount;
  onClose: () => void;
  onRefresh: () => void;
}

export default function AccountDetailsModal({
  account,
  onClose,
  onRefresh,
}: AccountDetailsModalProps) {
  const { user } = useAuth();
  const [transactions, setTransactions] = useState<PlaidTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const fetchTransactions = useCallback(async () => {
    if (!user) return;

    try {
      setLoading(true);
      setLoadFailed(false);

      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const response = await fetch(
        `/api/financial/transactions?accountId=${account.accountId}&startDate=${thirtyDaysAgo.toISOString()}&endDate=${new Date().toISOString()}`,
      );

      if (!response.ok) throw new Error("Transactions request failed");
      const data = await response.json();
      setTransactions(data.data || []);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [user, account.accountId]);

  useEffect(() => {
    if (user) {
      void fetchTransactions();
    }
  }, [account.accountId, user, fetchTransactions]);

  const handleSync = async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      // Trigger account sync via Plaid or manual refresh
      const response = await fetch(
        `/api/financial/accounts/${account.accountId}/sync`,
        {
          method: "POST",
        },
      );

      if (!response.ok) {
        /*
         * No simulated sync. This used to wait two seconds and then carry on as
         * though the refresh had happened — and since the route did not exist,
         * that is what every Sync press did: nothing, convincingly. Report the
         * failure instead.
         */
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "Sync failed");
      }

      await fetchTransactions();
      onRefresh();
    } catch {
      setSyncError(
        "We could not refresh this account. The figures shown are from the last sync.",
      );
    } finally {
      setSyncing(false);
    }
  };

  const formatCurrency = (amount: number): string => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
    }).format(amount);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-details-title"
        tabIndex={-1}
        className="bg-white dark:bg-slate-800 rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="p-6 border-b border-gray-200 dark:border-slate-700 sticky top-0 bg-white dark:bg-slate-800 z-10">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 bg-emerald-600 rounded-lg flex items-center justify-center text-white text-2xl font-bold">
                {account.institutionName.charAt(0)}
              </div>
              <div>
                <h2
                  id="account-details-title"
                  className="text-2xl font-bold text-gray-900 dark:text-white"
                >
                  {account.accountName}
                </h2>
                <div className="flex items-center gap-3 text-sm text-gray-600 dark:text-slate-300 mt-1">
                  <span>{account.institutionName}</span>
                  <span>••••{account.mask}</span>
                  <span className="px-2 py-1 bg-emerald-100 text-emerald-800 rounded text-xs font-semibold">
                    {account.accountType}
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Dismiss account details"
              className="text-gray-400 hover:text-gray-600 dark:text-slate-300 text-3xl"
            >
              ×
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Balance Info */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-emerald-600 rounded-lg p-6 text-white">
              <p className="text-sm font-semibold opacity-90 mb-2">
                Current Balance
              </p>
              <div className="text-3xl font-bold">
                {formatCurrency(account.currentBalance)}
              </div>
            </div>

            {account.availableBalance !== undefined && (
              <div className="bg-white dark:bg-slate-800 border-2 border-gray-200 dark:border-slate-700 rounded-lg p-6">
                <p className="text-sm font-semibold text-gray-600 dark:text-slate-300 mb-2">
                  Available Balance
                </p>
                <div className="text-3xl font-bold text-gray-900 dark:text-white">
                  {formatCurrency(account.availableBalance)}
                </div>
              </div>
            )}

            <div className="bg-white dark:bg-slate-800 border-2 border-gray-200 dark:border-slate-700 rounded-lg p-6">
              <p className="text-sm font-semibold text-gray-600 dark:text-slate-300 mb-2">
                Account Type
              </p>
              <div className="text-2xl font-bold text-gray-900 dark:text-white capitalize">
                {account.accountSubtype}
              </div>
              <div className="text-sm text-gray-500 dark:text-slate-400 mt-1">
                {account.currency}
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-3">
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing}
              className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {syncing ? (
                <span className="flex items-center gap-2">
                  <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                      fill="none"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                  Syncing...
                </span>
              ) : (
                "Sync Transactions"
              )}
            </button>
          </div>

          {syncError && (
            <p role="alert" className="text-sm text-red-600">
              {syncError}
            </p>
          )}

          {/* Account Details */}
          <div className="bg-gray-50 dark:bg-slate-900 rounded-lg p-6">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
              Account Details
            </h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-gray-600 dark:text-slate-300">
                  Institution:
                </span>
                <span className="ml-2 font-semibold text-gray-900 dark:text-white">
                  {account.institutionName}
                </span>
              </div>
              <div>
                <span className="text-gray-600 dark:text-slate-300">
                  Account ID:
                </span>
                <span className="ml-2 font-mono text-xs text-gray-900 dark:text-white">
                  ••••{account.mask}
                </span>
              </div>
              <div>
                <span className="text-gray-600 dark:text-slate-300">Type:</span>
                <span className="ml-2 font-semibold text-gray-900 dark:text-white capitalize">
                  {account.accountType}
                </span>
              </div>
              <div>
                <span className="text-gray-600 dark:text-slate-300">
                  Subtype:
                </span>
                <span className="ml-2 font-semibold text-gray-900 dark:text-white capitalize">
                  {account.accountSubtype}
                </span>
              </div>
              <div>
                <span className="text-gray-600 dark:text-slate-300">
                  Currency:
                </span>
                <span className="ml-2 font-semibold text-gray-900 dark:text-white">
                  {account.currency}
                </span>
              </div>
              <div>
                <span className="text-gray-600 dark:text-slate-300">
                  Last Synced:
                </span>
                <span className="ml-2 font-semibold text-gray-900 dark:text-white">
                  {formatSyncTime(account.lastSynced)}
                </span>
              </div>
            </div>
          </div>

          {/* Recent Transactions */}
          <div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
              Recent Transactions (Last 30 Days)
            </h3>
            {loading ? (
              <div className="space-y-3 animate-pulse" role="status">
                <span className="sr-only">Loading transactions</span>
                {[1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="h-16 bg-gray-200 dark:bg-slate-700 rounded"
                  ></div>
                ))}
              </div>
            ) : loadFailed ? (
              <LoadError
                message="We could not load the transactions for this account."
                onRetry={() => void fetchTransactions()}
              />
            ) : transactions.length > 0 ? (
              <div
                className="space-y-2 max-h-96 overflow-y-auto"
                role="region"
                aria-label="Recent transactions"
                tabIndex={0}
              >
                {transactions.map((txn) => (
                  <div
                    key={txn.id}
                    className="flex items-center justify-between p-4 border border-gray-200 dark:border-slate-700 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 dark:bg-slate-900 transition-colors"
                  >
                    <div className="flex-1">
                      <div className="font-semibold text-gray-900 dark:text-white">
                        {txn.name}
                      </div>
                      <div className="text-sm text-gray-600 dark:text-slate-300 mt-1">
                        {toCalendarDate(txn.date).toLocaleDateString()} •{" "}
                        {txn.category[0] || "Uncategorized"}
                      </div>
                      {txn.pending && (
                        <span className="inline-block mt-1 px-2 py-1 bg-yellow-100 text-yellow-800 text-xs rounded">
                          Pending
                        </span>
                      )}
                    </div>
                    <div
                      className={`text-lg font-bold ${txn.amount > 0 ? "text-red-600" : "text-green-600"}`}
                    >
                      {txn.amount > 0 ? "-" : "+"}
                      {formatCurrency(Math.abs(txn.amount))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-12 bg-gray-50 dark:bg-slate-900 rounded-lg">
                <p className="text-gray-600 dark:text-slate-300">
                  No transactions found
                </p>
                <p className="text-sm text-gray-500 dark:text-slate-400 mt-2">
                  Transactions will appear here once synced
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-6 border-t border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900">
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200 rounded-lg hover:bg-white dark:bg-slate-800 transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
