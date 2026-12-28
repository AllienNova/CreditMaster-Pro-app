/** How old the person's accounts are, measured from their own report. */

import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import {
  Body,
  BulletList,
  EmptyPanel,
  ErrorPanel,
  Fact,
  formatDate,
  LoadingPanel,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import {
  creditRepairApi,
  type CreditAccount,
} from "../../src/services/api/creditRepair";

const MONTHS_PER_YEAR = 12;

const HABITS = [
  "Think twice before closing an old card, especially one with no annual fee.",
  "Use an older card now and then. An issuer may close one that sits idle.",
  "If an old card has a fee, ask the issuer about switching to a no-fee card.",
  "Space out new applications. Each new account lowers your average age.",
];

function formatAge(months: number | null): string {
  if (months === null) return "Age unknown";
  const whole = Math.round(months);
  return `${Math.floor(whole / MONTHS_PER_YEAR)}y ${whole % MONTHS_PER_YEAR}m`;
}

function AccountAges({ accounts }: { accounts: readonly CreditAccount[] }) {
  const ages = accounts
    .map((account) => account.ageMonths)
    .filter((months): months is number => months !== null);
  const hasAges = ages.length > 0;
  const average = ages.reduce((sum, months) => sum + months, 0) / ages.length;
  return (
    <>
      <Section title="Overall">
        <Fact label="Average age" value={formatAge(hasAges ? average : null)} />
        <Fact
          label="Oldest account"
          value={formatAge(hasAges ? Math.max(...ages) : null)}
        />
        <Fact
          label="Newest account"
          value={formatAge(hasAges ? Math.min(...ages) : null)}
        />
      </Section>
      {accounts.map((account) => {
        const opened = formatDate(account.openDate);
        return (
          <Section key={account.id} title={account.name || "Unnamed account"}>
            <Fact label="Age" value={formatAge(account.ageMonths)} />
            {opened ? <Fact label="Opened" value={opened} /> : null}
          </Section>
        );
      })}
    </>
  );
}

export default function CreditAgeScreen() {
  const [accounts, setAccounts] = useState<CreditAccount[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const response = await creditRepairApi.getAccounts();
    if (response.success && response.data) setAccounts(response.data.accounts);
    else {
      setError(response.error?.message ?? "We could not load your accounts.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Screen header={<ScreenHeader title="Credit age" />}>
      <Body>
        How long you have had credit is one of the things scoring models look
        at. This is measured from the accounts on your report.
      </Body>
      {error ? (
        <View testID="age-error">
          <ErrorPanel message={error} onRetry={() => void load()} />
        </View>
      ) : null}
      {!error && !accounts ? (
        <View testID="age-loading">
          <LoadingPanel message="Loading your accounts..." />
        </View>
      ) : null}
      {!error && accounts?.length === 0 ? (
        <View testID="age-empty">
          <EmptyPanel
            title="No accounts yet"
            message="We need the accounts on your credit report to work out an age."
            actionLabel="See your credit reports"
            onAction={() => router.push("/reports")}
          />
        </View>
      ) : null}
      {!error && accounts && accounts.length > 0 ? (
        <AccountAges accounts={accounts} />
      ) : null}
      <Section title="Keeping your history">
        <BulletList items={HABITS} />
      </Section>
    </Screen>
  );
}
