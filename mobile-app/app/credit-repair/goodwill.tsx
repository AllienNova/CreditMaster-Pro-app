/** Goodwill letters: write one, and read the ones already written. */

import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { Button } from "../../src/components/Button";
import {
  Body,
  ChoiceGroup,
  EmptyPanel,
  ErrorPanel,
  Fact,
  Field,
  formatDate,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import { ShareableText } from "../../src/components/credit/ShareableText";
import {
  writeFailure,
  type WriteFailure,
} from "../../src/components/credit/writeFailure";
import { WriteFailurePanel } from "../../src/components/credit/WriteFailurePanel";
import {
  creditRepairApi,
  type GoodwillLetter,
  type GoodwillLetterRequest,
  type GoodwillLetterStatus,
} from "../../src/services/api/creditRepair";

const STATUS_LABELS: Record<GoodwillLetterStatus, string> = {
  draft: "Draft, not sent",
  sent: "Sent",
  response_received: "Answered",
  approved: "Approved",
  denied: "Refused",
  unknown: "Not known",
};

const REASONS = [
  "Financial Hardship",
  "Oversight/Mistake",
  "Medical Emergency",
  "Family Emergency",
  "Natural Disaster",
  "Identity Theft",
  "Other",
].map((reason) => ({ value: reason, label: reason }));

const NOT_SAID = "not_said";

const CUSTOMER_FOR = [
  { value: "<1", label: "Less than a year" },
  { value: "1-2", label: "1 to 2 years" },
  { value: "3-5", label: "3 to 5 years" },
  { value: "5+", label: "More than 5 years" },
  { value: NOT_SAID, label: "Prefer not to say" },
] as const;

const OTHER_LATE_PAYMENTS = [
  { value: "none", label: "None" },
  { value: "1-2", label: "1 or 2" },
  { value: "3-5", label: "3 to 5" },
  { value: "6+", label: "6 or more" },
  { value: NOT_SAID, label: "Prefer not to say" },
] as const;

const LAST_FOUR = /^\d{4}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const COULD_NOT_WRITE = "We couldn't write your letter. Try again.";

const EMPTY_FORM = {
  creditorName: "",
  accountNumber: "",
  latePaymentDate: "",
  reason: null as string | null,
  customerFor: NOT_SAID as (typeof CUSTOMER_FOR)[number]["value"],
  otherLatePayments: NOT_SAID as (typeof OTHER_LATE_PAYMENTS)[number]["value"],
  circumstances: "",
};

/** A real calendar day: "2026-02-31" is not one. */
function isCalendarDay(value: string): boolean {
  if (!DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function requestFrom(form: typeof EMPTY_FORM): GoodwillLetterRequest | null {
  const isComplete =
    form.creditorName.trim() !== "" &&
    LAST_FOUR.test(form.accountNumber) &&
    isCalendarDay(form.latePaymentDate) &&
    form.reason !== null;
  if (!isComplete || form.reason === null) return null;
  const circumstances = form.circumstances.trim();
  return {
    creditorName: form.creditorName.trim(),
    accountNumber: form.accountNumber,
    latePaymentDate: form.latePaymentDate,
    reason: form.reason,
    ...(form.customerFor !== NOT_SAID ? { customerFor: form.customerFor } : {}),
    ...(form.otherLatePayments !== NOT_SAID
      ? { otherLatePayments: form.otherLatePayments }
      : {}),
    ...(circumstances ? { circumstances } : {}),
  };
}

function LetterForm({
  onWritten,
}: {
  onWritten: (letter: GoodwillLetter) => void;
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [isWriting, setIsWriting] = useState(false);
  const [failure, setFailure] = useState<WriteFailure | null>(null);
  const request = requestFrom(form);

  const write = async () => {
    if (!request || isWriting) return;
    setIsWriting(true);
    setFailure(null);
    const response = await creditRepairApi.createGoodwillLetter(request);
    setIsWriting(false);
    if (response.success && response.data) {
      setForm(EMPTY_FORM);
      onWritten(response.data);
    } else {
      setFailure(writeFailure(response.error, COULD_NOT_WRITE));
    }
  };

  return (
    <Section title="Write a letter">
      <Field
        label="Creditor"
        value={form.creditorName}
        maxLength={120}
        onChangeText={(creditorName) => setForm({ ...form, creditorName })}
      />
      <Field
        label="Last four digits of the account"
        value={form.accountNumber}
        keyboardType="number-pad"
        maxLength={4}
        onChangeText={(accountNumber) => setForm({ ...form, accountNumber })}
      />
      <Field
        label="Date of the late payment"
        hint="Year, month, day, such as 2026-03-15"
        value={form.latePaymentDate}
        maxLength={10}
        onChangeText={(latePaymentDate) =>
          setForm({ ...form, latePaymentDate })
        }
      />
      <ChoiceGroup
        label="Why was it late?"
        options={REASONS}
        value={form.reason}
        onChange={(reason) => setForm({ ...form, reason })}
      />
      <ChoiceGroup
        label="How long have you been a customer?"
        options={CUSTOMER_FOR}
        value={form.customerFor}
        onChange={(customerFor) => setForm({ ...form, customerFor })}
      />
      <ChoiceGroup
        label="Other late payments on this account"
        options={OTHER_LATE_PAYMENTS}
        value={form.otherLatePayments}
        onChange={(otherLatePayments) =>
          setForm({ ...form, otherLatePayments })
        }
      />
      <Field
        label="What happened (optional)"
        hint="The letter is written from this. Leave out account numbers: the letter adds the account reference itself."
        value={form.circumstances}
        maxLength={1000}
        multiline
        onChangeText={(circumstances) => setForm({ ...form, circumstances })}
      />
      {failure ? <WriteFailurePanel failure={failure} /> : null}
      <Button
        title={isWriting ? "Writing..." : "Write my letter"}
        disabled={!request || isWriting}
        onPress={() => void write()}
      />
      {request ? null : (
        <Note>
          Fill in the creditor, the four digits, the date and the reason.
        </Note>
      )}
    </Section>
  );
}

export default function GoodwillScreen() {
  const [letters, setLetters] = useState<GoodwillLetter[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openLetter, setOpenLetter] = useState<GoodwillLetter | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const response = await creditRepairApi.getGoodwillLetters();
    if (response.success && response.data) setLetters(response.data.letters);
    else setError(response.error?.message ?? "We could not load your letters.");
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
      header={<ScreenHeader title="Goodwill letters" />}
      refreshing={isRefreshing}
      onRefresh={() => void refresh()}
    >
      <Body>
        A goodwill letter asks your creditor to remove a late payment as a
        courtesy. The creditor can say no.
      </Body>
      {openLetter?.letterContent ? (
        <>
          <ShareableText
            title={`Letter to ${openLetter.creditor}`}
            text={openLetter.letterContent}
          />
          <Note>
            Read it before you use it. We have not sent it: mail it to the
            creditor yourself.
          </Note>
          <Button
            title="Close letter"
            variant="outline"
            onPress={() => setOpenLetter(null)}
          />
        </>
      ) : (
        <LetterForm
          onWritten={(letter) => {
            setOpenLetter(letter);
            void load();
          }}
        />
      )}
      {error ? (
        <View testID="credit-repair-goodwill-error">
          <ErrorPanel message={error} onRetry={() => void load()} />
        </View>
      ) : null}
      {!error && !letters ? (
        <View testID="credit-repair-goodwill-loading">
          <LoadingPanel message="Loading your letters..." />
        </View>
      ) : null}
      {!error && letters?.length === 0 ? (
        <View testID="credit-repair-goodwill-empty">
          <EmptyPanel
            title="No goodwill letters yet"
            message="Letters you write are kept here."
          />
        </View>
      ) : null}
      {!error && letters
        ? letters.map((letter) => (
            <Section
              key={letter.id}
              title={letter.creditor || "Creditor not named"}
            >
              <Fact label="Status" value={STATUS_LABELS[letter.status]} />
              <Fact
                label="Written"
                value={formatDate(letter.createdAt) || "Not recorded"}
              />
              {letter.letterContent ? (
                <Button
                  title="Read letter"
                  accessibilityLabel={`Read letter to ${letter.creditor}`}
                  variant="outline"
                  onPress={() => setOpenLetter(letter)}
                />
              ) : null}
            </Section>
          ))
        : null}
    </Screen>
  );
}
