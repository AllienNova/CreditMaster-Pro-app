/**
 * Federal estimated tax dates, with amounts when an income is on file.
 *
 * Reminders and "mark as done" are gone: no route stores either, and the old
 * buttons said they had worked.
 */

import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Button } from "../../src/components/Button";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ScreenError } from "../../src/components/ScreenError";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { api } from "../../src/services/api/client";
import { Choice, formatDay, LOAD_ERROR, taxStyles } from "./index";

const TITLE = "Tax payment dates";
const LAST_DAY_OF_JANUARY_PAYMENT = 18;

interface TaxCalendar {
  year: number;
  profileMissing: boolean;
  deadlines: { quarter: number; date: string; incomePeriod: string }[];
  events: { id: string; date: string; description: string }[];
}

/** A year's last payment is due the next January, so it stays first until then. */
export function currentPaymentYear(now: Date = new Date()): number {
  const beforeLastPayment =
    now.getMonth() === 0 && now.getDate() <= LAST_DAY_OF_JANUARY_PAYMENT;
  return now.getFullYear() - (beforeLastPayment ? 1 : 0);
}

const isPast = (isoDate: string) =>
  isoDate.slice(0, 10) < new Date().toISOString().slice(0, 10);

export default function TaxCalendarScreen() {
  const router = useRouter();
  const [firstYear] = useState(currentPaymentYear);
  const [year, setYear] = useState(firstYear);
  const [calendar, setCalendar] = useState<TaxCalendar | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setCalendar(null);
    setError(null);
    const response = await api.get<TaxCalendar>(`/tax/calendar?year=${year}`);
    if (response.success && response.data) setCalendar(response.data);
    else setError(response.error?.message ?? LOAD_ERROR);
  }, [year]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return <ScreenError title={TITLE} message={error} onRetry={load} />;
  }
  if (!calendar) {
    return <ScreenLoading title={TITLE} message="Loading dates" />;
  }

  const amountFor = (date: string) =>
    calendar.events.find((event) => event.date.slice(0, 10) === date)
      ?.description;

  return (
    <SafeAreaView style={taxStyles.screen} edges={["top"]}>
      <ScreenHeader title={TITLE} />
      <ScrollView contentContainerStyle={taxStyles.content}>
        <Text style={taxStyles.muted}>
          Federal estimated tax is for income with no tax taken out, such as
          self-employment. If your employer takes tax from your pay, you may not
          need to make these payments.
        </Text>
        <View style={taxStyles.card}>
          <Text style={taxStyles.label}>Tax year</Text>
          {[firstYear, firstYear + 1].map((option) => (
            <Choice
              key={option}
              role="radio"
              label={String(option)}
              selected={option === year}
              onPress={() => setYear(option)}
            />
          ))}
        </View>
        <View style={taxStyles.card}>
          <Text accessibilityRole="header" style={taxStyles.heading}>
            Estimated tax for {calendar.year}
          </Text>
          {calendar.deadlines.map(({ quarter, date, incomePeriod }) => (
            <View key={quarter} style={taxStyles.item}>
              <Text style={taxStyles.itemTitle}>
                {formatDay(date)}
                {isPast(date) ? " (passed)" : ""}
              </Text>
              <Text style={taxStyles.muted}>
                Payment {quarter} of 4, for income from {incomePeriod}
              </Text>
              {amountFor(date) && (
                <Text style={taxStyles.muted}>{amountFor(date)}</Text>
              )}
            </View>
          ))}
          <Text style={taxStyles.muted}>
            Dates are from IRS Form 1040-ES. Your state may have its own dates.
            We do not send reminders.
          </Text>
        </View>
        {calendar.profileMissing && (
          <View style={taxStyles.card}>
            <Text style={taxStyles.muted}>
              We do not have your income for {calendar.year}, so we cannot say
              how much to pay.
            </Text>
            <Button
              title="Estimate my tax"
              variant="outline"
              onPress={() => router.push("/tax" as never)}
            />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
