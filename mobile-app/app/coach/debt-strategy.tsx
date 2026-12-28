/**
 * Debt Strategy: the two payoff orders side by side, simulated by the server
 * from the balances, rates and minimum payments the user entered.
 *
 * The coach engine this screen used to call filled in a missing rate with
 * 18.99% and a missing minimum with 2-3% of the balance, always reported $0
 * saved, and gave its 30-year cut-off as a payoff date.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { Button } from "../../src/components/Button";
import { Input } from "../../src/components/Input";
import {
  EmptyNote,
  ErrorState,
  Heading,
  kit,
  LoadingState,
} from "../../src/components/ScreenKit";
import {
  debtApi,
  type DebtPlanData,
} from "../../src/services/api/financial";
import {
  describeSavings,
  formatDollars,
  formatMonths,
  interestOutrunsPayment,
  monthFromNow,
  parseDollars,
  planFinishes,
  type PlanFigures,
} from "../../src/utils/coachMath";

const STRATEGIES = [
  {
    key: "avalanche",
    name: "Avalanche",
    how: "Highest interest rate first",
  },
  { key: "snowball", name: "Snowball", how: "Smallest balance first" },
] as const;

function StrategyCard({
  name,
  how,
  plan,
}: {
  name: string;
  how: string;
  plan: PlanFigures;
}) {
  const finishes = planFinishes(plan);
  const lines: [string, string][] = [
    [
      "Paid off",
      finishes
        ? `${monthFromNow(plan.totalMonths)}, in ${formatMonths(plan.totalMonths)}`
        : "Over 30 years. The payments barely cover the interest.",
    ],
    [
      "Interest you would pay",
      finishes
        ? formatDollars(Math.round(plan.totalInterestPaid))
        : "Not available",
    ],
    ["Interest saved", describeSavings(plan)],
  ];
  return (
    <View style={kit.card}>
      <Heading>{name}</Heading>
      <Text style={kit.muted}>{how}</Text>
      {lines.map(([label, value]) => (
        <View key={label} accessible>
          <Text style={kit.muted}>{label}</Text>
          <Text style={kit.body}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

export default function DebtStrategyScreen() {
  const [plan, setPlan] = useState<DebtPlanData | null>(null);
  const [failed, setFailed] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [extraText, setExtraText] = useState("");
  const [extraError, setExtraError] = useState<string | undefined>();
  const [extra, setExtra] = useState(0);
  // The amount the plans on screen were worked out with.
  const [shownExtra, setShownExtra] = useState(0);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setIsLoading(true);
    setFailed(false);
    const res = await debtApi.getDebtPlan(extra);
    // A slower answer for an older amount must not replace a newer one.
    if (request !== latest.current) return;
    if (res.success && res.data) {
      setPlan(res.data);
      setShownExtra(extra);
    } else {
      setPlan(null);
      setFailed(true);
    }
    setIsLoading(false);
  }, [extra]);

  useEffect(() => {
    void load();
  }, [load]);

  const applyExtra = () => {
    const isZero = /^\s*\$?0*(\.0*)?\s*$/.test(extraText);
    const amount = isZero ? 0 : parseDollars(extraText);
    if (amount === null) {
      setExtraError("Enter an amount such as 100, or leave it empty.");
      return;
    }
    setExtraError(undefined);
    setExtra(amount);
  };

  if (!plan) {
    return (
      <View style={[kit.screen, kit.content]}>
        {failed ? (
          <ErrorState
            message="Your debts could not be loaded."
            onRetry={() => void load()}
          />
        ) : (
          <LoadingState label="Loading your debts" />
        )}
      </View>
    );
  }

  if (plan.debts.length === 0) {
    return (
      <View style={[kit.screen, kit.content]}>
        <EmptyNote
          title="No debts added yet"
          message="Add your debts in Fynvita on the web to compare payoff orders here."
        />
      </View>
    );
  }

  const { overview, debts, comparison } = plan;
  return (
    <ScrollView
      style={kit.screen}
      contentContainerStyle={kit.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={isLoading} onRefresh={() => void load()} />
      }
    >
      <View style={kit.card}>
        <Heading>What you owe</Heading>
        <Text style={kit.figure}>{formatDollars(overview.totalDebt)}</Text>
        <Text style={kit.muted}>
          {`${debts.length} ${debts.length === 1 ? "debt" : "debts"}, ${formatDollars(overview.totalMinimumPayments)} a month in minimum payments`}
        </Text>
      </View>

      <View style={kit.card}>
        <Input
          label="Extra you could pay each month"
          accessibilityLabel="Extra you could pay each month, in dollars"
          keyboardType="decimal-pad"
          value={extraText}
          onChangeText={setExtraText}
          error={extraError}
        />
        <Button
          title="Compare"
          variant="outline"
          onPress={applyExtra}
          loading={isLoading}
        />
        <Text style={kit.muted}>
          {shownExtra > 0
            ? `The plans below include ${formatDollars(shownExtra)} extra a month.`
            : "The plans below use minimum payments only."}
        </Text>
      </View>

      {comparison ? (
        STRATEGIES.map(({ key, name, how }) => (
          <StrategyCard key={key} name={name} how={how} plan={comparison[key]} />
        ))
      ) : (
        <Text style={kit.body}>
          The two payoff orders could not be compared for these debts.
        </Text>
      )}
      <Text style={kit.muted}>
        Dates and interest are calculated from the balances, rates and minimum
        payments you entered, assuming no new charges.
      </Text>

      <View style={kit.card}>
        <Heading>Your debts</Heading>
        {debts.map((debt) => (
          <View key={debt.id}>
            <View style={kit.row}>
              <Text style={kit.strong}>{debt.name || "Unnamed debt"}</Text>
              <Text style={kit.strong}>{formatDollars(debt.balance)}</Text>
            </View>
            <Text style={kit.muted}>
              {`${debt.interestRate}% interest, ${formatDollars(debt.minimumPayment)} a month minimum`}
            </Text>
            {interestOutrunsPayment(debt) ? (
              <Text style={kit.body}>
                The minimum payment does not cover the interest, so this balance
                does not go down.
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
