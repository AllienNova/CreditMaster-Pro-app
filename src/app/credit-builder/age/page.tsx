"use client";

/**
 * Credit age, measured from the reader's tradelines. An account with no open
 * date is "Unknown" and left out of the averages. No score effect is shown.
 */

import { useAuth } from "@/hooks/useAuth";
import {
  type CreditAccount,
  useCreditAccounts,
} from "@/hooks/useCreditAccounts";
import { CheckList } from "@/components/credit/CheckList";
import {
  BODY_CLASS,
  EmptyPanel,
  HEADING_CLASS,
  LoadingPanel,
  PageHeader,
  PANEL_CLASS,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";

const MONTHS_PER_YEAR = 12;

const HABITS = [
  "Think twice before closing an old card, especially one with no annual fee.",
  "Use an older card now and then. An issuer may close one that sits idle.",
  "If an old card has a fee, ask the issuer about switching to a no-fee card.",
  "Space out new applications. Each new account lowers your average age.",
];

const formatAge = (months: number | null): string =>
  months === null ? "Unknown" : `${(months / MONTHS_PER_YEAR).toFixed(1)} yrs`;

function Figure({ label, months }: { label: string; months: number | null }) {
  return (
    <div className={PANEL_CLASS}>
      <dt className={BODY_CLASS}>{label}</dt>
      <dd className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">
        {formatAge(months)}
      </dd>
    </div>
  );
}

function AgeSummary({ accounts }: { accounts: readonly CreditAccount[] }) {
  const ages = accounts
    .filter((account) => !account.closedDate)
    .map((account) => account.ageMonths)
    .filter((months): months is number => months !== null);
  const isKnown = ages.length > 0;
  const average = ages.reduce((sum, months) => sum + months, 0) / ages.length;

  return (
    <section>
      <h2 className={`mb-4 ${HEADING_CLASS}`}>Your open accounts</h2>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Figure label="Average age" months={isKnown ? average : null} />
        <Figure label="Oldest account" months={isKnown ? Math.max(...ages) : null} />
        <Figure label="Newest account" months={isKnown ? Math.min(...ages) : null} />
      </dl>
    </section>
  );
}

function AccountList({ accounts }: { accounts: readonly CreditAccount[] }) {
  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>All accounts</h2>
      <ul className="mt-4 divide-y divide-gray-200 dark:divide-slate-700">
        {accounts.map((account) => (
          <li key={account.id} className="flex flex-wrap justify-between gap-3 py-4">
            <div>
              <h3 className={SUBHEADING_CLASS}>{account.creditorName}</h3>
              <p className={BODY_CLASS}>
                {account.closedDate ? "Account Closed" : "Account Open"}
                {account.openedDate && `, opened ${account.openedDate}`}
              </p>
            </div>
            <p className="font-semibold text-gray-900 dark:text-white">
              {formatAge(account.ageMonths)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function CreditAgePage() {
  const { loading: isAuthLoading } = useAuth();
  const { accounts, loading, error } = useCreditAccounts();
  const isLoading = isAuthLoading || loading;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader
        title="Credit age"
        back={{ href: "/credit-builder", label: "credit builder" }}
      >
        How long you have had credit is one of the things scoring models look at.
        This is measured from the accounts on your report.
      </PageHeader>
      {isLoading && <LoadingPanel label="Loading your accounts..." />}
      {!isLoading && error && (
        <div role="alert" className={PANEL_CLASS}>
          <p className="font-medium text-gray-900 dark:text-white">
            Your accounts could not be loaded
          </p>
          <p className={`mt-1 ${BODY_CLASS}`}>{error}</p>
        </div>
      )}
      {!isLoading && !error && accounts.length === 0 && (
        <EmptyPanel
          title="No accounts on your report yet"
          actions={[
            { href: "/dashboard/monitoring", label: "Open credit monitoring" },
          ]}
        >
          We need the accounts on your credit report to work out an age.
        </EmptyPanel>
      )}
      {!isLoading && !error && accounts.length > 0 && (
        <>
          <AgeSummary accounts={accounts} />
          <AccountList accounts={accounts} />
        </>
      )}
      <CheckList title="Keeping your history" items={HABITS} />
    </div>
  );
}
