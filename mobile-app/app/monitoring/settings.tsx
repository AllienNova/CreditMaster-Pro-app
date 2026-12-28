/** Which bureaus and which changes to watch, saved to the account. */

import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { Button } from "../../src/components/Button";
import {
  Body,
  ErrorPanel,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
  SwitchRow,
} from "../../src/components/credit/ScreenKit";
import type { MonitoringSettings } from "../../src/services/api/credit";
import { useCreditStore } from "../../src/store/creditStore";

const BUREAUS = [
  { key: "experianEnabled", label: "Experian" },
  { key: "equifaxEnabled", label: "Equifax" },
  { key: "transunionEnabled", label: "TransUnion" },
] as const;

type Preference = keyof MonitoringSettings["alertPreferences"];

const CHANGES: readonly { key: Preference; label: string }[] = [
  { key: "scoreChanges", label: "Score changes" },
  { key: "newAccounts", label: "New accounts" },
  { key: "inquiries", label: "New inquiries" },
  { key: "addressChanges", label: "Address changes" },
  { key: "fraudAlerts", label: "Fraud alerts" },
];

const CHANNELS: readonly { key: Preference; label: string }[] = [
  { key: "emailNotifications", label: "Email" },
  { key: "smsNotifications", label: "Text message" },
];

type SaveState = "idle" | "saving" | "saved" | "failed";

const SAVE_MESSAGES: Partial<Record<SaveState, string>> = {
  saved: "Your settings are saved.",
  failed: "We could not save your settings. Try again.",
};

function SettingsForm({ initial }: { initial: MonitoringSettings }) {
  const saveMonitoringSettings = useCreditStore(
    (state) => state.saveMonitoringSettings,
  );
  const [settings, setSettings] = useState(initial);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const isSaving = saveState === "saving";

  const change = (next: MonitoringSettings) => {
    setSettings(next);
    setSaveState("idle");
  };

  const save = async () => {
    setSaveState("saving");
    setSaveState((await saveMonitoringSettings(settings)) ? "saved" : "failed");
  };

  const preferenceRows = (rows: typeof CHANGES) =>
    rows.map(({ key, label }) => (
      <SwitchRow
        key={key}
        label={label}
        value={settings.alertPreferences[key]}
        disabled={isSaving}
        onChange={(value) =>
          change({
            ...settings,
            alertPreferences: { ...settings.alertPreferences, [key]: value },
          })
        }
      />
    ));

  const message = SAVE_MESSAGES[saveState];
  return (
    <>
      <Section title="Bureaus to watch">
        {BUREAUS.map(({ key, label }) => (
          <SwitchRow
            key={key}
            label={label}
            value={settings[key]}
            disabled={isSaving}
            onChange={(value) => change({ ...settings, [key]: value })}
          />
        ))}
        <Note>Turning a bureau on here does not connect it.</Note>
      </Section>
      <Section title="Changes you want to hear about">
        {preferenceRows(CHANGES)}
      </Section>
      <Section title="How you want to hear">
        {preferenceRows(CHANNELS)}
        <Note>
          We keep these choices, but alerts are shown only in the app for now.
        </Note>
      </Section>
      {message ? (
        <View accessibilityLiveRegion="polite">
          <Body>{message}</Body>
        </View>
      ) : null}
      <Button
        title="Save settings"
        loading={isSaving}
        onPress={() => void save()}
      />
    </>
  );
}

export default function MonitoringSettingsScreen() {
  const { monitoringStatus, monitoringError, fetchMonitoringStatus } =
    useCreditStore();
  const load = useCallback(() => {
    void fetchMonitoringStatus();
  }, [fetchMonitoringStatus]);
  useEffect(load, [load]);

  return (
    <Screen header={<ScreenHeader title="Monitoring settings" />}>
      {monitoringError ? (
        <ErrorPanel message={monitoringError} onRetry={load} />
      ) : null}
      {!monitoringError && !monitoringStatus ? (
        <LoadingPanel message="Loading your settings..." />
      ) : null}
      {!monitoringError && monitoringStatus ? (
        <SettingsForm initial={monitoringStatus.settings} />
      ) : null}
    </Screen>
  );
}
