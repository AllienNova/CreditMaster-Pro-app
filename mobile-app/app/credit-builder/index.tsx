/** Every credit building tool, each saying what it does. */

import React from "react";
import { router, type Href } from "expo-router";
import {
  Body,
  IconButton,
  LinkRow,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";

type Tool = {
  href: Href;
  icon: React.ComponentProps<typeof LinkRow>["icon"];
  title: string;
  detail: string;
};

const GROUPS: readonly { title: string; tools: readonly Tool[] }[] = [
  {
    title: "Your credit today",
    tools: [
      {
        href: "/credit/score-detail",
        icon: "speedometer-outline",
        title: "Your scores",
        detail: "The scores on your account, by bureau",
      },
      {
        href: "/credit-builder/utilization",
        icon: "card-outline",
        title: "Credit utilization",
        detail: "How much of each limit you are using",
      },
      {
        href: "/credit-builder/age",
        icon: "time-outline",
        title: "Credit age",
        detail: "How old your accounts are",
      },
      {
        href: "/credit-builder/mix",
        icon: "layers-outline",
        title: "Credit mix",
        detail: "The kinds of accounts you have",
      },
      {
        href: "/credit-builder/payments",
        icon: "calendar-outline",
        title: "Rent payments",
        detail: "Payments tracked for rent reporting",
      },
      {
        href: "/credit-builder/goals",
        icon: "flag-outline",
        title: "Credit goals",
        detail: "Your recorded scores and what to work on",
      },
    ],
  },
  {
    title: "Build credit",
    tools: [
      {
        href: "/credit-builder/loan",
        icon: "cash-outline",
        title: "Credit builder loans",
        detail: "Work out what an offer would cost",
      },
      {
        href: "/credit-builder/secured-card",
        icon: "lock-closed-outline",
        title: "Secured cards",
        detail: "Check a deposit and limit before you apply",
      },
      {
        href: "/credit-builder/authorized-user",
        icon: "people-outline",
        title: "Authorized user",
        detail: "What to check before you are added",
      },
      {
        href: "/credit-builder/simulator",
        icon: "calculator-outline",
        title: "Score simulator",
        detail: "What can move a credit score",
      },
      {
        href: "/credit-builder/debt-strategy",
        icon: "git-compare-outline",
        title: "Debt strategy",
        detail: "Compare the order you pay debts in",
      },
    ],
  },
  {
    title: "Fix and protect",
    tools: [
      {
        href: "/credit-repair/goodwill",
        icon: "mail-outline",
        title: "Goodwill letter",
        detail: "Ask a creditor to forgive a late payment",
      },
      {
        href: "/credit-builder/pay-for-delete",
        icon: "chatbubble-outline",
        title: "Pay for delete",
        detail: "How to ask a collector, and what to get in writing",
      },
      {
        href: "/credit-builder/freeze",
        icon: "shield-outline",
        title: "Credit freeze",
        detail: "Record a freeze at each bureau",
      },
      {
        href: "/credit-builder/identity-theft",
        icon: "alert-circle-outline",
        title: "Identity theft",
        detail: "A checklist for recovering",
      },
      {
        href: "/reports",
        icon: "document-text-outline",
        title: "Credit reports",
        detail: "The reports on your account",
      },
    ],
  },
];

export default function CreditBuilderScreen() {
  return (
    <Screen
      header={
        <ScreenHeader
          title="Credit builder"
          right={
            <IconButton
              icon="help-circle-outline"
              label="Help"
              onPress={() => router.push("/help")}
            />
          }
        />
      }
    >
      <Body>Tools for building and checking your credit.</Body>
      {GROUPS.map((group) => (
        <Section key={group.title} title={group.title}>
          {group.tools.map((tool) => (
            <LinkRow
              key={tool.title}
              title={tool.title}
              detail={tool.detail}
              icon={tool.icon}
              onPress={() => router.push(tool.href)}
            />
          ))}
        </Section>
      ))}
    </Screen>
  );
}
