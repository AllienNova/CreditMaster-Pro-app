/**
 * Guidance for federal student loans, checked on studentaid.gov on 2026-12-27.
 * Fynvita has no link to federal loan records, so this asks instead of guessing.
 */

import React, { useState } from "react";
import {
  Body,
  ChoiceGroup,
  ExternalLink,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";

interface Program {
  title: string;
  body: string;
  link: { title: string; url: string };
}

const SITUATIONS = [
  { value: "default", label: "Yes, in default" },
  { value: "not_default", label: "No" },
  { value: "unsure", label: "I am not sure" },
] as const;

type Situation = (typeof SITUATIONS)[number]["value"];

const DEFAULT_LINK = {
  title: "Read the official steps",
  url: "https://studentaid.gov/manage-loans/default/get-out",
};

const PROGRAMS: Record<Situation, readonly Program[]> = {
  default: [
    {
      title: "Rehabilitate the loan",
      body: "You agree a monthly amount based on your finances and make nine on-time payments within ten months. When you finish, the default itself is removed from your credit history. Earlier late payments can remain.",
      link: DEFAULT_LINK,
    },
    {
      title: "Combine it into a new Direct Loan",
      body: "You may be able to consolidate a defaulted loan once you have made repayment arrangements. A court judgment or wage garnishment can rule this out.",
      link: DEFAULT_LINK,
    },
  ],
  not_default: [
    {
      title: "Income-driven repayment",
      body: "Your payment depends on your income and family size. Which plans you can use depends on when you borrowed: a loan first paid out on or after July 1, 2026 can use only the Repayment Assistance Plan. Any balance left at the end of the plan can be forgiven, and that may be taxed.",
      link: {
        title: "Compare plans with the official loan simulator",
        url: "https://studentaid.gov/loan-simulator/",
      },
    },
    {
      title: "Public Service Loan Forgiveness",
      body: "If you work full time for a government body or a qualifying nonprofit, what is left on your Direct Loans can be forgiven after 120 qualifying payments. The payments have to be made under a qualifying plan.",
      link: {
        title: "Check your employer",
        url: "https://studentaid.gov/pslf/",
      },
    },
    {
      title: "Direct Consolidation",
      body: "This combines federal loans into one with one payment. Unpaid interest is added to the balance, and some benefits of the old loans can be lost, so check before you apply.",
      link: {
        title: "Read about consolidation",
        url: "https://studentaid.gov/manage-loans/consolidation",
      },
    },
  ],
  unsure: [
    {
      title: "Look up your loan status",
      body: "Your studentaid.gov account lists every federal loan you have, who services it and whether it is in default. Private loans are not listed there.",
      link: { title: "Go to studentaid.gov", url: "https://studentaid.gov/" },
    },
  ],
};

export default function LoanProgramsScreen() {
  const [situation, setSituation] = useState<Situation | null>(null);
  return (
    <Screen header={<ScreenHeader title="Student loan guide" />}>
      <Body>
        Answer one question to see your options for federal loans. We are not
        connected to federal loan records, so we cannot look up your status.
      </Body>
      <Section title="Are any of your federal loans in default?">
        <ChoiceGroup
          label="Your answer"
          options={SITUATIONS}
          value={situation}
          onChange={setSituation}
        />
      </Section>
      {situation
        ? PROGRAMS[situation].map(({ title, body, link }) => (
            <Section key={title} title={title}>
              <Body>{body}</Body>
              <ExternalLink title={link.title} url={link.url} />
            </Section>
          ))
        : null}
      <Section title="Programs that have ended">
        <Body>
          The SAVE plan and the Fresh Start program are closed. If you were on
          SAVE, your servicer will tell you when you have to pick another plan.
        </Body>
        <ExternalLink
          title="Read about the end of SAVE"
          url="https://studentaid.gov/articles/save/"
        />
      </Section>
      <Note>
        Rules change. Confirm them at studentaid.gov or with your servicer. You
        never have to pay anyone to apply for a federal program.
      </Note>
    </Screen>
  );
}
