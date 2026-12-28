/**
 * Bill negotiation: scripts the user can read or send, and a record of how it
 * went. Fynvita contacts nobody. The server's savings estimates come from a
 * fixed price table, so none is shown and the user sets their own target.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card } from "../../src/components/Card";
import { ScreenError } from "../../src/components/ScreenError";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { EmptyNotice } from "../../src/components/financial/EmptyNotice";
import { lightTheme as theme } from "../../src/constants/theme";
import {
  billNegotiationApi,
  type BillNegotiation,
  type NegotiableBill,
  type NegotiationChannel,
  type NegotiationResult,
} from "../../src/services/api/financial";
import { formatLabel, formatMoney, parseAmount } from "../../src/utils/money";

const TITLE = "Bill negotiation";

const CHANNELS: { id: NegotiationChannel; label: string }[] = [
  { id: "phone", label: "Phone" },
  { id: "email", label: "Email" },
  { id: "chat", label: "Chat" },
];

const RESULTS: { id: NegotiationResult; label: string }[] = [
  { id: "success", label: "They agreed" },
  { id: "partial_success", label: "They offered something" },
  { id: "rejected", label: "They said no" },
  { id: "pending", label: "Waiting to hear back" },
];

const TIPS = [
  "Look up a current price from another provider first.",
  "Have your latest bill and account number ready.",
  "Ask for the team that handles cancellations.",
  "Get the new price in writing, with the date it ends.",
];

function Choices<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T | null;
  onChange: (id: T) => void;
}) {
  return (
    <View style={styles.choices} accessibilityRole="radiogroup">
      {options.map(({ id, label }) => {
        const checked = id === value;
        return (
          <TouchableOpacity
            key={id}
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            onPress={() => onChange(id)}
            style={[styles.choice, checked && styles.choiceOn]}
          >
            <Text style={[styles.choiceText, checked && styles.choiceTextOn]}>
              {label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function ActionButton({
  label,
  busy,
  onPress,
}: {
  label: string;
  busy?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ disabled: !!busy, busy: !!busy }}
      disabled={busy}
      onPress={onPress}
      style={[styles.button, busy && styles.buttonBusy]}
    >
      <Text style={styles.buttonText}>{busy ? "Working..." : label}</Text>
    </TouchableOpacity>
  );
}

function BillRow({
  bill,
  onPrepared,
}: {
  bill: NegotiableBill;
  onPrepared: (negotiation: BillNegotiation) => void;
}) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const prepare = async () => {
    const amount = parseAmount(target);
    if (amount === null || amount >= bill.currentAmount) {
      setError(`Enter an amount below ${formatMoney(bill.currentAmount)}.`);
      return;
    }
    setBusy(true);
    setError(null);
    const res = await billNegotiationApi
      .prepare(bill.billId, amount)
      .catch(() => ({ success: false as const, data: undefined }));
    setBusy(false);
    if (res.success && res.data) onPrepared(res.data);
    else setError("We could not write your scripts. Try again.");
  };

  return (
    <View style={styles.row}>
      <Text style={styles.rowTitle}>{bill.merchantName}</Text>
      <Text style={styles.body}>
        {formatLabel(bill.category)}, {formatMoney(bill.currentAmount)} now
      </Text>
      {open ? (
        <>
          <Text style={styles.label}>What would you like to pay instead?</Text>
          <TextInput
            accessibilityLabel={`Target amount for ${bill.merchantName}`}
            keyboardType="decimal-pad"
            style={styles.input}
            value={target}
            onChangeText={setTarget}
          />
          <ActionButton
            label="Write my scripts"
            busy={busy}
            onPress={prepare}
          />
        </>
      ) : (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Prepare to ask ${bill.merchantName}`}
          onPress={() => setOpen(true)}
          style={styles.link}
        >
          <Text style={styles.linkText}>Prepare to ask</Text>
        </TouchableOpacity>
      )}
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function RecordForm({
  negotiation,
  method,
  onRecorded,
}: {
  negotiation: BillNegotiation;
  method: NegotiationChannel;
  onRecorded: (
    negotiation: BillNegotiation,
    outcome: NegotiationResult,
  ) => void;
}) {
  const [outcome, setOutcome] = useState<NegotiationResult | null>(null);
  const [offer, setOffer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needsOffer = outcome === "success" || outcome === "partial_success";

  const save = async () => {
    const offeredAmount = parseAmount(offer);
    if (!outcome) return setError("Choose how it went.");
    if (needsOffer && offeredAmount === null) {
      return setError("Enter the price they offered.");
    }
    setBusy(true);
    setError(null);
    const res = await billNegotiationApi
      .recordAttempt(negotiation.id, {
        method,
        outcome,
        ...(needsOffer && offeredAmount !== null ? { offeredAmount } : {}),
      })
      .catch(() => ({ success: false as const, data: undefined }));
    setBusy(false);
    if (res.success && res.data) onRecorded(res.data, outcome);
    else setError("We could not save that. Try again.");
  };

  return (
    <>
      <Text style={styles.label}>Record how it went</Text>
      <Choices options={RESULTS} value={outcome} onChange={setOutcome} />
      {needsOffer ? (
        <TextInput
          accessibilityLabel="Price they offered"
          placeholder="Price they offered"
          placeholderTextColor={theme.colors.textSecondary}
          keyboardType="decimal-pad"
          style={styles.input}
          value={offer}
          onChangeText={setOffer}
        />
      ) : null}
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <ActionButton label="Save" busy={busy} onPress={save} />
    </>
  );
}

function NegotiationCard({
  negotiation,
  onRecorded,
}: {
  negotiation: BillNegotiation;
  onRecorded: (
    negotiation: BillNegotiation,
    outcome: NegotiationResult,
  ) => void;
}) {
  const [channel, setChannel] = useState<NegotiationChannel>("phone");
  const { attempts, scripts } = negotiation;
  return (
    <Card style={styles.card}>
      <Text style={styles.heading} accessibilityRole="header">
        {negotiation.merchantName}
      </Text>
      <Text style={styles.body}>
        {formatMoney(negotiation.currentAmount)} now. You are asking for{" "}
        {formatMoney(negotiation.targetAmount)}.
      </Text>
      {attempts > 0 ? (
        <Text style={styles.body}>
          {attempts === 1
            ? "1 attempt recorded"
            : `${attempts} attempts recorded`}
        </Text>
      ) : null}
      <Choices options={CHANNELS} value={channel} onChange={setChannel} />
      {scripts ? (
        <>
          <Text style={styles.note}>
            Replace anything in [brackets]. Only quote a price you have actually
            found.
          </Text>
          <Text style={styles.script} selectable>
            {scripts[channel]}
          </Text>
        </>
      ) : null}
      <RecordForm
        key={attempts}
        negotiation={negotiation}
        method={channel}
        onRecorded={onRecorded}
      />
    </Card>
  );
}

export default function BillNegotiatorScreen() {
  const [bills, setBills] = useState<NegotiableBill[] | null>(null);
  const [active, setActive] = useState<BillNegotiation[]>([]);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    const res = await billNegotiationApi
      .getOverview()
      .catch(() => ({ success: false as const, data: undefined }));
    if (!res.success || !res.data) return setFailed(true);
    setBills(res.data.bills);
    setActive(res.data.active);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Held here because the server lists a negotiation as active only once an
  // attempt has been recorded.
  const onPrepared = (billId: string) => (negotiation: BillNegotiation) => {
    setSaved(null);
    setActive((current) => [negotiation, ...current]);
    setBills((current) => current?.filter((b) => b.billId !== billId) ?? null);
  };

  const onRecorded = (next: BillNegotiation, outcome: NegotiationResult) => {
    setSaved(`Saved for ${next.merchantName}.`);
    setActive((current) =>
      outcome === "success"
        ? current.filter((n) => n.id !== next.id)
        : current.map((n) => (n.id === next.id ? next : n)),
    );
  };

  if (failed) {
    return (
      <ScreenError
        title={TITLE}
        message="We could not load your bills."
        onRetry={load}
      />
    );
  }
  if (!bills)
    return <ScreenLoading title={TITLE} message="Loading your bills..." />;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title={TITLE} />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.intro}>
          Scripts for asking for a lower bill, and a record of how it went. You
          make the call; we do not contact the company.
        </Text>
        {saved ? (
          <Text style={styles.saved} accessibilityLiveRegion="polite">
            {saved}
          </Text>
        ) : null}
        {active.map((negotiation) => (
          <NegotiationCard
            key={negotiation.id}
            negotiation={negotiation}
            onRecorded={onRecorded}
          />
        ))}
        <Card style={styles.card}>
          <Text style={styles.heading} accessibilityRole="header">
            Bills you could ask about
          </Text>
          {bills.length === 0 ? (
            <EmptyNotice
              title="No bills to ask about yet"
              message="Internet, phone and insurance bills found in your accounts will appear here."
              actionLabel="Go to your bills"
              onAction={() => router.push("/financial/bills")}
            />
          ) : (
            <Text style={styles.note}>
              Providers sometimes lower bills like these when asked. We do not
              know what yours will offer.
            </Text>
          )}
          {bills.map((bill) => (
            <BillRow
              key={bill.billId}
              bill={bill}
              onPrepared={onPrepared(bill.billId)}
            />
          ))}
        </Card>
        <Card style={styles.card}>
          <Text style={styles.heading} accessibilityRole="header">
            Before you ask
          </Text>
          {TIPS.map((tip) => (
            <Text key={tip} style={styles.tip}>
              {tip}
            </Text>
          ))}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, paddingTop: 0 },
  intro: {
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
  },
  card: { marginBottom: theme.spacing.md },
  heading: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  row: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing.md,
    marginTop: theme.spacing.md,
  },
  rowTitle: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
  },
  body: { fontSize: 14, lineHeight: 20, color: theme.colors.text },
  tip: {
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.text,
    marginTop: theme.spacing.sm,
  },
  note: { fontSize: 13, lineHeight: 19, color: theme.colors.textSecondary },
  label: {
    fontSize: 14,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
    marginTop: theme.spacing.md,
  },
  script: {
    fontSize: 14,
    lineHeight: 21,
    color: theme.colors.text,
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginTop: theme.spacing.sm,
  },
  choices: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing.sm,
    marginVertical: theme.spacing.sm,
  },
  choice: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  choiceOn: {
    borderColor: theme.colors.primaryDark,
    backgroundColor: theme.colors.primaryDark,
  },
  choiceText: { fontSize: 14, color: theme.colors.text },
  choiceTextOn: { color: "#FFFFFF", fontWeight: theme.fontWeight.semibold },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.md,
    marginVertical: theme.spacing.sm,
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
  },
  button: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.primaryDark,
    marginTop: theme.spacing.sm,
  },
  buttonBusy: { opacity: 0.6 },
  buttonText: { color: "#FFFFFF", fontWeight: theme.fontWeight.semibold },
  link: { minHeight: 44, justifyContent: "center" },
  linkText: {
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.primaryDark,
  },
  error: { color: theme.colors.error, marginTop: theme.spacing.sm },
  saved: { color: theme.colors.text, marginBottom: theme.spacing.md },
});
