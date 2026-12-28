/** One credit alert, and where to go about it. */

import React, { useCallback, useEffect, useState } from "react";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { Button } from "../../../src/components/Button";
import {
  ALERT_SEVERITY_LABELS,
  alertTypeLabel,
} from "../../../src/components/credit/alertLabels";
import {
  Body,
  bureauName,
  EmptyPanel,
  ErrorPanel,
  Fact,
  formatDate,
  LinkRow,
  LoadingPanel,
  Screen,
  ScreenHeader,
  Section,
} from "../../../src/components/credit/ScreenKit";
import type { MonitoringAlert } from "../../../src/services/api/credit";
import { useCreditStore } from "../../../src/store/creditStore";

interface NextStep {
  title: string;
  href: Href;
}

const HISTORY: NextStep = {
  title: "See your score history",
  href: "/credit/history",
};
const FACTORS: NextStep = {
  title: "See your credit factors",
  href: "/credit/factors",
};
const DISPUTE: NextStep = {
  title: "Dispute it if it is wrong",
  href: "/dispute/create",
};
const FREEZE: NextStep = {
  title: "Freeze your credit",
  href: "/credit-builder/freeze",
};
const INQUIRIES: NextStep = {
  title: "See your inquiries",
  href: "/credit-repair/inquiries",
};
const THEFT: NextStep = {
  title: "Steps for identity theft",
  href: "/credit-builder/identity-theft",
};

const NEXT_STEPS: Record<MonitoringAlert["type"], readonly NextStep[]> = {
  score_change: [HISTORY, FACTORS],
  new_account: [DISPUTE, FREEZE],
  inquiry: [INQUIRIES, DISPUTE],
  address_change: [DISPUTE, FREEZE],
  fraud_alert: [FREEZE, THEFT],
  derogatory: [DISPUTE, FACTORS],
};

function AlertDetail({ alert }: { alert: MonitoringAlert }) {
  const acknowledgeAlert = useCreditStore((state) => state.acknowledgeAlert);
  const [isMarking, setIsMarking] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  const markRead = async () => {
    setIsMarking(true);
    setHasFailed(false);
    setHasFailed(!(await acknowledgeAlert(alert.id)));
    setIsMarking(false);
  };

  return (
    <>
      <Section title={alert.title}>
        <Body>{alert.message ?? alert.description}</Body>
        <Fact label="Type" value={alertTypeLabel(alert)} />
        <Fact
          label="Importance"
          value={ALERT_SEVERITY_LABELS[alert.severity]}
        />
        <Fact
          label="Bureau"
          value={alert.bureau ? bureauName(alert.bureau) : "Not recorded"}
        />
        <Fact
          label="Date"
          value={formatDate(alert.createdAt) || "Not recorded"}
        />
        <Fact label="Status" value={alert.acknowledged ? "Read" : "New"} />
      </Section>
      {hasFailed ? (
        <ErrorPanel message="We could not mark this alert as read." />
      ) : null}
      {alert.acknowledged ? null : (
        <Button
          title="Mark as read"
          loading={isMarking}
          onPress={() => void markRead()}
        />
      )}
      <Section title="What you can do">
        {NEXT_STEPS[alert.type].map(({ title, href }) => (
          <LinkRow
            key={title}
            title={title}
            onPress={() => router.push(href)}
          />
        ))}
        <LinkRow title="Get help" onPress={() => router.push("/help")} />
      </Section>
    </>
  );
}

export default function AlertDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { alerts, alertError, fetchAlerts } = useCreditStore();
  const [hasLoaded, setHasLoaded] = useState(false);
  const alert = alerts.find((candidate) => candidate.id === id);
  const isKnown = alert !== undefined;

  const load = useCallback(async () => {
    await fetchAlerts();
    setHasLoaded(true);
  }, [fetchAlerts]);

  // Opened from a notification, the alert may not be in the store yet.
  useEffect(() => {
    if (!isKnown) void load();
  }, [isKnown, load]);

  if (alert) {
    return (
      <Screen header={<ScreenHeader title="Credit alert" />}>
        <AlertDetail alert={alert} />
      </Screen>
    );
  }
  return (
    <Screen header={<ScreenHeader title="Credit alert" />}>
      {alertError ? (
        <ErrorPanel message={alertError} onRetry={() => void load()} />
      ) : null}
      {!alertError && !hasLoaded ? (
        <LoadingPanel message="Loading the alert..." />
      ) : null}
      {!alertError && hasLoaded ? (
        <EmptyPanel
          title="We could not find that alert"
          message="It is not among the alerts on your account."
          actionLabel="See all alerts"
          onAction={() => router.replace("/monitoring/alerts")}
        />
      ) : null}
    </Screen>
  );
}
