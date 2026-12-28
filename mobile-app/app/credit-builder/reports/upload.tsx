/** Reading an uploaded report is not possible yet, so nothing is accepted. */

import React from "react";
import { router } from "expo-router";
import {
  EmptyPanel,
  LinkRow,
  Screen,
  ScreenHeader,
  Section,
} from "../../../src/components/credit/ScreenKit";

export default function UploadCreditReportScreen() {
  return (
    <Screen header={<ScreenHeader title="Upload a credit report" />}>
      <EmptyPanel
        title="Report upload is not available yet"
        message="We cannot read an uploaded report yet. Your credit reports page shows any reports already on your account."
        actionLabel="See your credit reports"
        onAction={() => router.push("/reports")}
      />
      <Section title="Found a mistake on a report?">
        <LinkRow
          title="Start a dispute"
          detail="Write to the bureau about the item"
          onPress={() => router.push("/dispute/create")}
        />
      </Section>
    </Screen>
  );
}
