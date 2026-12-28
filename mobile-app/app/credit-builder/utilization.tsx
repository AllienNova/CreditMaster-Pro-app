/** How much of each card's limit is in use, from the cards on the account. */

import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import {
  Body,
  BulletList,
  EmptyPanel,
  ErrorPanel,
  Fact,
  formatDollars,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import {
  creditRepairApi,
  type CreditCard,
} from "../../src/services/api/creditRepair";

const HABITS = [
  "Pay some of the balance before the statement closes, if you can.",
  "Think twice before closing an old card, especially one with no annual fee.",
  "Ask what kind of credit check a limit increase needs before you request one.",
];

const usedShare = (balance: number, limit: number): string =>
  limit > 0 ? `${Math.round((balance / limit) * 100)}%` : "No limit recorded";

function CardUse({
  cards,
  incompleteCount,
}: {
  cards: readonly CreditCard[];
  incompleteCount: number;
}) {
  const balance = cards.reduce((sum, card) => sum + card.balance, 0);
  const limit = cards.reduce((sum, card) => sum + card.limit, 0);
  return (
    <>
      {cards.length > 0 ? (
        <Section title="All cards together">
          <Fact label="Limit in use" value={usedShare(balance, limit)} />
          <Fact label="Total balance" value={formatDollars(balance)} />
          <Fact label="Total limit" value={formatDollars(limit)} />
        </Section>
      ) : null}
      {cards.map((card) => (
        <Section key={card.id} title={card.name || "Card without a name"}>
          <Fact
            label="Limit in use"
            value={usedShare(card.balance, card.limit)}
          />
          <Fact label="Balance" value={formatDollars(card.balance)} />
          <Fact label="Limit" value={formatDollars(card.limit)} />
        </Section>
      ))}
      {incompleteCount > 0 ? (
        <Note>
          {`${incompleteCount} more not shown, because the balance or limit is missing.`}
        </Note>
      ) : null}
    </>
  );
}

export default function UtilizationScreen() {
  const [data, setData] = useState<{
    cards: CreditCard[];
    incompleteCount: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const response = await creditRepairApi.getCards();
    if (response.success && response.data) setData(response.data);
    else {
      setError(response.error?.message ?? "We could not load your cards.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const hasNone =
    data !== null && data.cards.length === 0 && data.incompleteCount === 0;

  return (
    <Screen header={<ScreenHeader title="Credit utilization" />}>
      <Body>
        Utilization is the share of your credit limits you are using. Lower is
        generally better for a score.
      </Body>
      {error ? (
        <View testID="utilization-error">
          <ErrorPanel message={error} onRetry={() => void load()} />
        </View>
      ) : null}
      {!error && !data ? (
        <View testID="utilization-loading">
          <LoadingPanel message="Loading your cards..." />
        </View>
      ) : null}
      {!error && hasNone ? (
        <View testID="utilization-empty">
          <EmptyPanel
            title="No credit cards yet"
            message="There are no cards with a balance and a limit on your account."
            actionLabel="Check a card's figures yourself"
            onAction={() => router.push("/credit-builder/secured-card")}
          />
        </View>
      ) : null}
      {!error && data && !hasNone ? <CardUse {...data} /> : null}
      <Section title="Keeping balances low">
        <BulletList items={HABITS} />
      </Section>
    </Screen>
  );
}
