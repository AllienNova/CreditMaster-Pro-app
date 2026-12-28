/**
 * The person's own record of the freezes they have placed. A freeze is placed
 * and lifted at the bureau, never here, and no PIN is asked for or kept.
 */

import React, { useCallback, useEffect, useState } from "react";
import { Button } from "../../src/components/Button";
import {
  Body,
  BulletList,
  bureauName,
  ErrorPanel,
  ExternalLink,
  Fact,
  Field,
  formatDate,
  LoadingPanel,
  Note,
  Result,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import {
  creditFreezeApi,
  type BureauFreeze,
  type FreezeBureau,
  type FreezeStatus,
} from "../../src/services/api/creditBuilder";

const MAX_CONFIRMATION_LENGTH = 64;

/** Each bureau's own freeze page. */
const FREEZE_PAGES: Record<FreezeBureau, string> = {
  equifax:
    "https://www.equifax.com/personal/credit-report-services/credit-freeze/",
  experian: "https://www.experian.com/help/credit-freeze/",
  transunion: "https://www.transunion.com/credit-freeze",
};

const STATUS_LABELS: Record<FreezeStatus, string> = {
  frozen: "Frozen",
  unfrozen: "Not frozen",
  unknown: "Not recorded",
};

/** ftc.gov and usa.gov on credit freezes. */
const FREEZE_FACTS = [
  "Placing and lifting a freeze is free.",
  "While it is on, nobody can open a new credit account in your name. Lift it before you apply for credit yourself.",
  "You have to ask each of the three bureaus.",
  "A request made online or by phone must take effect within one business day. A lift must happen within one hour.",
];

function overallStatus(bureaus: readonly BureauFreeze[]): string {
  const frozen = bureaus.filter((b) => b.freezeStatus === "frozen").length;
  if (bureaus.length > 0 && frozen === bureaus.length) {
    return "Frozen at all three bureaus";
  }
  return frozen > 0 ? "Frozen at some bureaus" : "No freezes recorded";
}

function BureauRecord({
  bureau,
  onRecord,
  isSaving,
}: {
  bureau: BureauFreeze;
  onRecord: (status: "frozen" | "unfrozen", confirmation: string) => void;
  isSaving: boolean;
}) {
  const [confirmation, setConfirmation] = useState("");
  const name = bureauName(bureau.id);
  const isFrozen = bureau.freezeStatus === "frozen";
  const recordedOn = formatDate(bureau.lastUpdated);
  const nextStatus = isFrozen ? "unfrozen" : "frozen";
  return (
    <Section title={name}>
      <Fact label="Your record" value={STATUS_LABELS[bureau.freezeStatus]} />
      {recordedOn ? <Fact label="Recorded on" value={recordedOn} /> : null}
      {bureau.confirmationNumber ? (
        <Fact label="Confirmation number" value={bureau.confirmationNumber} />
      ) : null}
      <ExternalLink
        title={`Freeze or lift a freeze at ${name}`}
        url={FREEZE_PAGES[bureau.id]}
      />
      <Field
        label={`${name} confirmation number (optional)`}
        hint="Never enter a PIN or password here."
        value={confirmation}
        onChangeText={setConfirmation}
        maxLength={MAX_CONFIRMATION_LENGTH}
        autoCapitalize="characters"
      />
      <Button
        title={isFrozen ? "Record that I lifted it" : "Record that I froze it"}
        accessibilityLabel={
          isFrozen
            ? `Record that I lifted my ${name} freeze`
            : `Record that I froze my ${name} report`
        }
        variant="outline"
        disabled={isSaving}
        onPress={() => onRecord(nextStatus, confirmation.trim())}
      />
    </Section>
  );
}

export default function CreditFreezeScreen() {
  const [bureaus, setBureaus] = useState<BureauFreeze[] | null>(null);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setHasLoadError(false);
    const response = await creditFreezeApi.getStatus();
    if (response.success && response.data?.bureaus) {
      setBureaus(response.data.bureaus);
    } else {
      setHasLoadError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const record = async (
    bureau: FreezeBureau,
    status: "frozen" | "unfrozen",
    confirmationNumber: string,
  ) => {
    setIsSaving(true);
    setMessage(null);
    const response = await creditFreezeApi.record({
      bureau,
      status,
      ...(confirmationNumber ? { confirmationNumber } : {}),
    });
    setIsSaving(false);
    if (!response.success) {
      setMessage("We couldn't save that. Please try again.");
      return;
    }
    setMessage(`Your ${bureauName(bureau)} record is saved.`);
    await load();
  };

  return (
    <Screen header={<ScreenHeader title="Credit freeze" />}>
      <Body>
        Freeze or lift your credit at each bureau, then record it here so you
        can see where you stand.
      </Body>
      {hasLoadError ? (
        <ErrorPanel
          message="We could not load what you have recorded."
          onRetry={() => void load()}
        />
      ) : null}
      {!hasLoadError && !bureaus ? (
        <LoadingPanel message="Loading your freeze record..." />
      ) : null}
      {!hasLoadError && bureaus ? (
        <Section title={overallStatus(bureaus)}>
          <Note>
            Based on what you have recorded here. Fynvita cannot read your
            freeze status from the bureaus.
          </Note>
        </Section>
      ) : null}
      {message ? <Result>{message}</Result> : null}
      {!hasLoadError && bureaus
        ? bureaus.map((bureau) => (
            <BureauRecord
              key={`${bureau.id}-${bureau.lastUpdated ?? "none"}`}
              bureau={bureau}
              isSaving={isSaving}
              onRecord={(status, confirmation) =>
                void record(bureau.id, status, confirmation)
              }
            />
          ))
        : null}
      <Section title="About freezes">
        <BulletList items={FREEZE_FACTS} />
      </Section>
    </Screen>
  );
}
