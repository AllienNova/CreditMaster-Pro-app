import type { PlaidAccount } from "@/lib/financial/plaid-service";
import { formatUsd } from "./LoadStates";

/** Linked accounts with the balance each institution last reported. */
export function AccountRows({
  title,
  accounts,
  emptyText,
}: {
  title: string;
  accounts: PlaidAccount[];
  emptyText?: string;
}) {
  return (
    <section className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
        {title}
      </h2>
      {accounts.length === 0 && emptyText && (
        <p className="text-gray-600 dark:text-slate-300">{emptyText}</p>
      )}
      <ul className="divide-y divide-gray-200 dark:divide-slate-700">
        {accounts.map((account) => (
          <li
            key={account.id}
            className="py-3 flex items-center justify-between gap-4"
          >
            <div>
              <p className="font-medium text-gray-900 dark:text-white">
                {account.accountName}
              </p>
              <p className="text-sm text-gray-600 dark:text-slate-300">
                {account.institutionName}
                {account.mask ? `, ending ${account.mask}` : ""}
              </p>
            </div>
            <p className="font-semibold text-gray-900 dark:text-white">
              {formatUsd(account.currentBalance)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function StatTile({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
      <p className="text-sm text-gray-600 dark:text-slate-300">{label}</p>
      <p className="mt-1 text-3xl font-bold text-gray-900 dark:text-white">
        {value}
      </p>
      {note && (
        <p className="mt-1 text-sm text-gray-600 dark:text-slate-300">{note}</p>
      )}
    </div>
  );
}
