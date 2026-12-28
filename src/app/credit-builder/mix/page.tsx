"use client";

/**
 * Counts the reader's accounts by kind. No diversity score and no "ideal"
 * count: no scoring model publishes one, and it would push people toward debt.
 */

import { Icon } from "@/components/ui/Icon";
import { useAuth } from "@/hooks/useAuth";
import {
  type CreditAccount,
  useCreditAccounts,
} from "@/hooks/useCreditAccounts";
import {
  BODY_CLASS,
  EmptyPanel,
  HEADING_CLASS,
  LoadingPanel,
  PageHeader,
  PANEL_CLASS,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";

/** `credit_accounts.account_type` values that count toward each row. */
const ACCOUNT_KINDS = [
  {
    name: "Credit cards",
    note: "Revolving credit: the balance and payment change each month.",
    icon: "credit-card",
    matches: ["credit_card", "revolving", "charge_card"],
  },
  {
    name: "Personal and other loans",
    note: "Installment credit: a fixed payment until it is paid off.",
    icon: "banknotes",
    matches: ["installment", "personal_loan", "loan"],
  },
  {
    name: "Mortgage",
    note: "Installment credit secured on a home.",
    icon: "home",
    matches: ["mortgage", "real_estate"],
  },
  {
    name: "Auto loan",
    note: "Installment credit secured on a vehicle.",
    icon: "truck",
    matches: ["auto", "auto_loan", "vehicle"],
  },
  {
    name: "Student loan",
    note: "Installment credit for education.",
    icon: "academic-cap",
    matches: ["student", "student_loan", "education"],
  },
] as const;

/** Bureau feeds vary in case and spacing; compare on one normal form. */
const normaliseType = (accountType: string): string =>
  accountType.trim().toLowerCase().replace(/[\s-]+/g, "_");

const countOf = (
  accounts: readonly CreditAccount[],
  matches: readonly string[],
): number =>
  accounts.filter((account) =>
    matches.includes(normaliseType(account.accountType)),
  ).length;

function MixList({ accounts }: { accounts: readonly CreditAccount[] }) {
  const counts = ACCOUNT_KINDS.map((kind) => ({
    ...kind,
    count: countOf(accounts, kind.matches),
  }));
  const uncounted =
    accounts.length - counts.reduce((sum, kind) => sum + kind.count, 0);

  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>Accounts on your report</h2>
      <ul className="mt-4 divide-y divide-gray-200 dark:divide-slate-700">
        {counts.map(({ name, note, icon, count }) => (
          <li key={name} className="flex items-start gap-4 py-4">
            <Icon name={icon} className="h-6 w-6 shrink-0 text-emerald-700" />
            <div className="min-w-0 flex-1">
              <h3 className={SUBHEADING_CLASS}>{name}</h3>
              <p className={BODY_CLASS}>{note}</p>
            </div>
            <p className="shrink-0 font-semibold text-gray-900 dark:text-white">
              {count} account{count === 1 ? "" : "s"}
            </p>
          </li>
        ))}
      </ul>
      {uncounted > 0 && (
        <p className={`mt-3 ${BODY_CLASS}`}>
          {uncounted} more could not be sorted into a kind.
        </p>
      )}
    </section>
  );
}

export default function CreditMixPage() {
  const { loading: isAuthLoading } = useAuth();
  const { accounts, loading, error } = useCreditAccounts();
  const isLoading = isAuthLoading || loading;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader
        title="Credit mix"
        back={{ href: "/credit-builder", label: "credit builder" }}
      >
        The kinds of credit on your report. Mix is usually a small part of a
        score.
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
          There is nothing to count because we found no accounts, not because you
          have none of that kind.
        </EmptyPanel>
      )}
      {!isLoading && !error && accounts.length > 0 && (
        <MixList accounts={accounts} />
      )}
      <section className={PANEL_CLASS}>
        <h2 className={HEADING_CLASS}>Do you need another kind of account?</h2>
        <p className={`mt-2 ${BODY_CLASS}`}>
          Probably not for the sake of the mix. Open credit only when you need it
          and can afford the payments. A loan you do not need costs interest and
          adds an inquiry to your report.
        </p>
      </section>
    </div>
  );
}
