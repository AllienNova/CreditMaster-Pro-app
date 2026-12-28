/** What goes into a credit score, and which parts we can measure. */

import React, { useCallback } from "react";
import { View } from "react-native";
import { router, type Href } from "expo-router";
import {
  MeasuredFactors,
  UnmeasuredFactors,
} from "../../src/components/credit/CreditFactorList";
import {
  EmptyPanel,
  ErrorPanel,
  LinkRow,
  LoadingPanel,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import { useScreenLoad } from "../../src/components/credit/useScreenLoad";
import { useCreditStore } from "../../src/store/creditStore";

const WORK_ON: readonly { title: string; href: Href }[] = [
  { title: "Payments", href: "/credit-builder/payments" },
  { title: "Card use", href: "/credit-builder/utilization" },
  { title: "Age of accounts", href: "/credit-builder/age" },
  { title: "Mix of accounts", href: "/credit-builder/mix" },
  { title: "Inquiries", href: "/credit-repair/inquiries" },
];

export default function FactorsScreen() {
  const { factors, unavailableFactors, factorsError, fetchFactors } =
    useCreditStore();
  const load = useCallback(() => fetchFactors(), [fetchFactors]);
  const { hasLoaded, isRefreshing, refresh } = useScreenLoad(load);

  const isEmpty = factors.length === 0 && unavailableFactors.length === 0;
  return (
    <Screen
      header={<ScreenHeader title="Credit factors" />}
      refreshing={isRefreshing}
      onRefresh={() => void refresh()}
    >
      {factorsError ? (
        <ErrorPanel message={factorsError} onRetry={() => void refresh()} />
      ) : null}
      {!factorsError && isEmpty && !hasLoaded ? (
        <View testID="factors-loading">
          <LoadingPanel message="Loading your factors..." />
        </View>
      ) : null}
      {!factorsError && isEmpty && hasLoaded ? (
        <EmptyPanel
          title="Nothing measured yet"
          message="We work these out from the accounts you link."
          actionLabel="Connect an account"
          onAction={() => router.push("/settings/connected-accounts")}
        />
      ) : null}
      {!factorsError && !isEmpty ? (
        <>
          <MeasuredFactors factors={factors} />
          <UnmeasuredFactors factors={unavailableFactors} />
        </>
      ) : null}
      <Section title="Work on each one">
        {WORK_ON.map(({ title, href }) => (
          <LinkRow
            key={title}
            title={title}
            onPress={() => router.push(href)}
          />
        ))}
      </Section>
    </Screen>
  );
}
