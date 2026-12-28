/** Compares two payoff orders for the debts recorded on the account. */

import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import {
  Body,
  BulletList,
  ChoiceGroup,
  EmptyPanel,
  ErrorPanel,
  Fact,
  formatDollars,
  LinkRow,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import { debtApi, type DebtPlanData } from "../../src/services/api/financial";

type Order = "avalanche" | "snowball";

const ORDERS: readonly { value: Order; label: string }[] = [
  { value: "avalanche", label: "Highest rate first" },
  { value: "snowball", label: "Smallest balance first" },
];

const ORDER_DETAILS: Record<Order, { name: string; about: string }> = {
  avalanche: {
    name: "Debt Avalanche",
    about:
      "Pay the debt with the highest interest rate first. This usually costs the least interest.",
  },
  snowball: {
    name: "Debt Snowball",
    about:
      "Pay the smallest balance first. You clear a debt sooner, and may pay more interest.",
  },
};

const CONSOLIDATION_CHECKS = [
  "Compare the total cost, not only the monthly payment. A longer term can cost more.",
  "Count every fee, such as an origination or balance transfer fee.",
  "On a promotional rate, check what the rate becomes when it ends.",
  "A loan secured on your home puts the home at risk if you fall behind.",
  "A nonprofit credit counselor can go through your options with you.",
];

function DebtPlan({ plan }: { plan: DebtPlanData }) {
  const [order, setOrder] = useState<Order>("avalanche");
  const result = plan.comparison?.[order];
  const debts = [...plan.debts].sort((a, b) =>
    order === "avalanche"
      ? b.interestRate - a.interestRate
      : a.balance - b.balance,
  );
  return (
    <>
      <Section title="What you owe">
        <Fact
          label="Total debt"
          value={formatDollars(plan.overview.totalDebt)}
        />
        <Fact
          label="Average APR"
          value={
            plan.overview.debtCount > 0
              ? `${plan.overview.averageInterestRate.toFixed(1)}%`
              : "None"
          }
        />
      </Section>
      <ChoiceGroup
        label="Payoff order"
        options={ORDERS}
        value={order}
        onChange={setOrder}
      />
      <Section title={ORDER_DETAILS[order].name}>
        <Body>{ORDER_DETAILS[order].about}</Body>
        {result ? (
          <>
            <Fact
              label="Time to clear"
              value={`${result.totalMonths} months`}
            />
            <Fact
              label="Interest you would pay"
              value={formatDollars(result.totalInterestPaid)}
            />
            <Note>
              Worked out from the debts on your account, paying the minimums
              only and adding no new charges.
            </Note>
          </>
        ) : (
          <View testID="credit-builder-debt-strategy-comparison-unavailable">
            <Note>
              Payoff comparison isn't available right now. Pull to refresh to
              try again.
            </Note>
          </View>
        )}
      </Section>
      {debts.map((debt, index) => (
        <Section key={debt.id} title={`${index + 1}. ${debt.name}`}>
          <Fact label="Balance" value={formatDollars(debt.balance)} />
          <Fact label="Interest rate" value={`${debt.interestRate}% APR`} />
          <Fact
            label="Minimum payment"
            value={`${formatDollars(debt.minimumPayment)} a month`}
          />
        </Section>
      ))}
      {plan.comparison?.recommendationReason ? (
        <Section title="How they compare">
          <Body>{plan.comparison.recommendationReason}</Body>
        </Section>
      ) : null}
      <LinkRow
        title="Try paying extra"
        detail="See how a larger payment changes the result"
        icon="calculator-outline"
        onPress={() => router.push("/financial/debt")}
      />
    </>
  );
}

export default function DebtStrategyScreen() {
  const [plan, setPlan] = useState<DebtPlanData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const response = await debtApi.getDebtPlan(0);
    if (response.success && response.data) setPlan(response.data);
    else setError(response.error?.message ?? "We could not load your debts.");
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async () => {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  };

  return (
    <Screen
      header={<ScreenHeader title="Debt strategy" />}
      refreshing={isRefreshing}
      onRefresh={() => void refresh()}
    >
      {error ? (
        <View testID="credit-builder-debt-strategy-error">
          <ErrorPanel message={error} onRetry={() => void load()} />
        </View>
      ) : null}
      {!error && !plan ? (
        <View testID="credit-builder-debt-strategy-loading">
          <LoadingPanel message="Loading your debts..." />
        </View>
      ) : null}
      {!error && plan?.debts.length === 0 ? (
        <View testID="credit-builder-debt-strategy-empty">
          <EmptyPanel
            title="No debts tracked yet"
            message="Add a credit card, loan or other debt to compare the order you pay them in."
            actionLabel="Go to your debts"
            onAction={() => router.push("/financial/debt")}
          />
        </View>
      ) : null}
      {!error && plan && plan.debts.length > 0 ? (
        <DebtPlan plan={plan} />
      ) : null}
      <Section title="Before you combine debts into one loan">
        <BulletList items={CONSOLIDATION_CHECKS} />
      </Section>
    </Screen>
  );
}
