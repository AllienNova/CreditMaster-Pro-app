/** The kinds of credit on the person's own report. */

import React, { useCallback, useEffect, useState } from "react";
import { router } from "expo-router";
import {
  Body,
  EmptyPanel,
  ErrorPanel,
  Fact,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import {
  creditRepairApi,
  type CreditAccount,
} from "../../src/services/api/creditRepair";

const KINDS = [
  {
    name: "Credit cards",
    types: ["credit_card", "revolving", "charge_card"],
    about: "Revolving credit: the balance and payment change each month.",
  },
  {
    name: "Personal and other loans",
    types: ["installment", "personal_loan", "loan"],
    about: "Installment credit: a fixed payment until it is paid off.",
  },
  {
    name: "Mortgage",
    types: ["mortgage", "real_estate"],
    about: "Installment credit secured on a home.",
  },
  {
    name: "Auto loan",
    types: ["auto", "auto_loan", "vehicle"],
    about: "Installment credit secured on a vehicle.",
  },
  {
    name: "Student loan",
    types: ["student", "student_loan", "education"],
    about: "Installment credit for education.",
  },
];

const normalizeType = (type: string): string =>
  type
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

const countLabel = (count: number): string =>
  count === 1 ? "1 account" : `${count} accounts`;

function AccountKinds({ accounts }: { accounts: readonly CreditAccount[] }) {
  const types = accounts.map((account) => normalizeType(account.type));
  const known = new Set(KINDS.flatMap((kind) => kind.types));
  const unsorted = types.filter((type) => !known.has(type)).length;
  return (
    <>
      {KINDS.map((kind) => (
        <Section key={kind.name} title={kind.name}>
          <Fact
            label="On your report"
            value={countLabel(
              types.filter((type) => kind.types.includes(type)).length,
            )}
          />
          <Body>{kind.about}</Body>
        </Section>
      ))}
      {unsorted > 0 ? (
        <Note>{`${unsorted} more could not be sorted into a kind.`}</Note>
      ) : null}
    </>
  );
}

export default function CreditMixScreen() {
  const [accounts, setAccounts] = useState<CreditAccount[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const response = await creditRepairApi.getAccounts();
    if (response.success && response.data) setAccounts(response.data.accounts);
    else setError("We could not load the accounts on your report.");
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Screen header={<ScreenHeader title="Credit mix" />}>
      <Body>
        The kinds of credit on your report. Mix is usually a small part of a
        score.
      </Body>
      {error ? (
        <ErrorPanel message={error} onRetry={() => void load()} />
      ) : null}
      {!error && !accounts ? (
        <LoadingPanel message="Loading your accounts..." />
      ) : null}
      {!error && accounts?.length === 0 ? (
        <EmptyPanel
          title="No accounts on your report yet"
          message="There is nothing to count because we found no accounts, not because you have none of that kind."
          actionLabel="See your credit reports"
          onAction={() => router.push("/reports")}
        />
      ) : null}
      {!error && accounts && accounts.length > 0 ? (
        <AccountKinds accounts={accounts} />
      ) : null}
      <Section title="Do you need another kind of account?">
        <Body>
          Probably not for the sake of the mix. Open credit only when you need
          it and can afford the payments. A loan you do not need costs interest
          and adds an inquiry to your report.
        </Body>
      </Section>
    </Screen>
  );
}
