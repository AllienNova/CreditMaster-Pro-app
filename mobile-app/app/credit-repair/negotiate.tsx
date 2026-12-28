/** Writes what to say to a collector, and lists negotiations on the account. */

import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { Button } from "../../src/components/Button";
import {
  Body,
  BulletList,
  CheckRow,
  ChoiceGroup,
  EmptyPanel,
  ErrorPanel,
  Fact,
  Field,
  formatDate,
  formatDollars,
  LoadingPanel,
  Note,
  NumberField,
  parseAmount,
  Result,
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
  type NegotiationDebt,
  type NegotiationRequest,
  type NegotiationScripts,
  type NegotiationStatus,
} from "../../src/services/api/creditRepair";

const STATUS_LABELS: Record<NegotiationStatus, string> = {
  pending: "Not started",
  negotiating: "Negotiating",
  agreed: "Agreed, not paid yet",
  paid: "Paid",
  completed: "Completed",
  failed: "No agreement",
  unknown: "Not known",
};

const TIPS = [
  "Ask the collector to confirm the debt before you offer anything",
  "Get any agreement in writing before you pay",
  "Offer only what you can afford",
];

const SCRIPT_CHOICES = [
  { value: "phoneScript", label: "Phone call" },
  { value: "emailScript", label: "Email" },
  { value: "letterScript", label: "Letter" },
] as const;

type ScriptKey = (typeof SCRIPT_CHOICES)[number]["value"];

const MAX_PERCENT = 100;
const COULD_NOT_WRITE =
  "We could not write your scripts. Try again in a moment.";

const EMPTY_FORM = {
  agency: "",
  reference: "",
  creditor: "",
  balance: "",
  offer: "",
  hasHardship: false,
};

function requestFrom(form: typeof EMPTY_FORM): NegotiationRequest | null {
  const currentBalance = parseAmount(form.balance);
  const targetSettlement = parseAmount(form.offer);
  const isOfferValid =
    targetSettlement !== null &&
    Number.isInteger(targetSettlement) &&
    targetSettlement >= 1 &&
    targetSettlement <= MAX_PERCENT;
  if (!currentBalance || !isOfferValid) return null;
  if (!form.agency.trim() || !form.reference.trim()) return null;
  return {
    collectionAgency: form.agency.trim(),
    collectionId: form.reference.trim(),
    ...(form.creditor.trim() ? { originalCreditor: form.creditor.trim() } : {}),
    currentBalance,
    targetSettlement,
    financialHardship: form.hasHardship,
  };
}

function Scripts({ scripts }: { scripts: NegotiationScripts }) {
  const [kind, setKind] = useState<ScriptKey>("phoneScript");
  const label =
    SCRIPT_CHOICES.find((choice) => choice.value === kind)?.label ?? "";
  return (
    <>
      <Note>
        Read it before you use it and change anything that is not true for you.
        Fill in the parts in square brackets. Nothing has been sent.
      </Note>
      <ChoiceGroup
        label="How will you contact them?"
        options={SCRIPT_CHOICES}
        value={kind}
        onChange={setKind}
      />
      <ShareableText title={label} text={scripts[kind]} />
    </>
  );
}

function ScriptForm({
  onWritten,
}: {
  onWritten: (scripts: NegotiationScripts) => void;
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [isWriting, setIsWriting] = useState(false);
  const [failure, setFailure] = useState<WriteFailure | null>(null);
  const request = requestFrom(form);

  const write = async () => {
    if (!request || isWriting) return;
    setIsWriting(true);
    setFailure(null);
    const response = await creditRepairApi.createNegotiation(request);
    setIsWriting(false);
    if (response.success && response.data) onWritten(response.data);
    else setFailure(writeFailure(response.error, COULD_NOT_WRITE));
  };

  return (
    <Section title="Write to a collector">
      <Field
        label="Collection agency"
        value={form.agency}
        maxLength={120}
        onChangeText={(agency) => setForm({ ...form, agency })}
      />
      <Field
        label="Account or reference number"
        hint="From the collector's letter"
        value={form.reference}
        maxLength={120}
        onChangeText={(reference) => setForm({ ...form, reference })}
      />
      <Field
        label="Original creditor (optional)"
        value={form.creditor}
        maxLength={120}
        onChangeText={(creditor) => setForm({ ...form, creditor })}
      />
      <NumberField
        label="Balance they say you owe ($)"
        value={form.balance}
        onChangeText={(balance) => setForm({ ...form, balance })}
      />
      <NumberField
        label="Your offer (% of the balance)"
        hint="A whole number from 1 to 100"
        value={form.offer}
        onChangeText={(offer) => setForm({ ...form, offer })}
      />
      {request ? (
        <Result>
          {`You would offer about ${formatDollars(
            (request.currentBalance * request.targetSettlement) / MAX_PERCENT,
          )}.`}
        </Result>
      ) : null}
      <CheckRow
        label="I am in financial hardship"
        detail="The scripts say so only if you tick this."
        checked={form.hasHardship}
        onToggle={() => setForm({ ...form, hasHardship: !form.hasHardship })}
      />
      {failure ? <WriteFailurePanel failure={failure} /> : null}
      <Button
        title={isWriting ? "Writing..." : "Write my scripts"}
        disabled={!request || isWriting}
        onPress={() => void write()}
      />
    </Section>
  );
}

const amountOrGap = (amount: number | null): string =>
  amount === null ? "Not recorded" : formatDollars(amount);

export default function NegotiateScreen() {
  const [debts, setDebts] = useState<NegotiationDebt[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scripts, setScripts] = useState<NegotiationScripts | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const response = await creditRepairApi.getNegotiations();
    if (response.success && response.data) setDebts(response.data.debts);
    else {
      setError(
        response.error?.message ?? "We could not load your negotiations.",
      );
    }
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
      header={<ScreenHeader title="Debt negotiation" />}
      refreshing={isRefreshing}
      onRefresh={() => void refresh()}
    >
      <Body>
        Ask a collector to settle a debt and remove it from your reports. They
        can say no.
      </Body>
      {scripts ? (
        <>
          <Scripts scripts={scripts} />
          <Button
            title="Write another"
            variant="outline"
            onPress={() => setScripts(null)}
          />
        </>
      ) : (
        <ScriptForm
          onWritten={(written) => {
            setScripts(written);
            void load();
          }}
        />
      )}
      <Section title="Before you contact them">
        <BulletList items={TIPS} />
      </Section>
      {error ? (
        <View testID="credit-repair-negotiate-error">
          <ErrorPanel message={error} onRetry={() => void load()} />
        </View>
      ) : null}
      {!error && !debts ? (
        <View testID="credit-repair-negotiate-loading">
          <LoadingPanel message="Loading your negotiations..." />
        </View>
      ) : null}
      {!error && debts?.length === 0 ? (
        <View testID="credit-repair-negotiate-empty">
          <EmptyPanel
            title="No debts in negotiation yet"
            message="Each set of scripts you write is recorded here."
          />
        </View>
      ) : null}
      {!error && debts
        ? debts.map((debt) => {
            const updated = formatDate(debt.updatedAt);
            return (
              <Section
                key={debt.id}
                title={debt.creditor || "Collector not named"}
              >
                <Fact label="Status" value={STATUS_LABELS[debt.status]} />
                <Fact label="Balance" value={amountOrGap(debt.balance)} />
                {debt.originalBalance !== null ? (
                  <Fact
                    label="Original balance"
                    value={formatDollars(debt.originalBalance)}
                  />
                ) : null}
                {updated ? <Fact label="Updated" value={updated} /> : null}
              </Section>
            );
          })
        : null}
    </Screen>
  );
}
