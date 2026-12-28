/**
 * What a person can do to protect their identity. Fynvita does not watch for
 * identity theft: no such service is connected, so this shows no status.
 */

import React from "react";
import { router } from "expo-router";
import {
  Body,
  ExternalLink,
  LinkRow,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";

export default function IdentityProtectionScreen() {
  return (
    <Screen header={<ScreenHeader title="Protect your identity" />}>
      <Section title="Identity monitoring">
        <Body>
          This is not active. We do not scan the dark web or watch your Social
          Security number, so we cannot tell you whether you are at risk.
        </Body>
      </Section>
      <Section title="What you can do now">
        <LinkRow
          title="Freeze your credit"
          detail="Free, and it stops most new accounts in your name"
          icon="lock-closed-outline"
          onPress={() => router.push("/credit-builder/freeze")}
        />
        <LinkRow
          title="Report identity theft"
          detail="Steps to take, in order"
          icon="alert-circle-outline"
          onPress={() => router.push("/credit-builder/identity-theft")}
        />
        <LinkRow
          title="Check your inquiries"
          detail="Look for companies you do not recognize"
          icon="search-outline"
          onPress={() => router.push("/credit-repair/inquiries")}
        />
      </Section>
      <Section title="Official help">
        <ExternalLink
          title="Report it and get a recovery plan"
          url="https://www.identitytheft.gov/"
        />
        <ExternalLink
          title="How freezes and fraud alerts work"
          url="https://consumer.ftc.gov/articles/credit-freezes-and-fraud-alerts"
        />
        <Note>These open in your browser.</Note>
      </Section>
    </Screen>
  );
}
