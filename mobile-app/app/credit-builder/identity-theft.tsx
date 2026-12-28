/**
 * What to do after identity theft. Ticks last while the screen is open and the
 * screen says so. Recorded accounts are the person's own rows.
 */

import React, { useCallback, useEffect, useState } from "react";
import { router } from "expo-router";
import {
  Body,
  CheckRow,
  ErrorPanel,
  ExternalLink,
  Fact,
  formatDollars,
  LinkRow,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import {
  identityTheftApi,
  type ReportedFraudAccount,
} from "../../src/services/api/creditBuilder";

interface RecoveryStep {
  id: string;
  title: string;
  details: string;
}

/** Follows IdentityTheft.gov and consumer.ftc.gov on freezes and alerts. */
const PHASES: readonly { title: string; steps: readonly RecoveryStep[] }[] = [
  {
    title: "Do these first",
    steps: [
      {
        id: "call-companies",
        title: "Call the companies where fraud happened",
        details:
          "Ask for the fraud department. Have the account closed or frozen, then change its password and PIN.",
      },
      {
        id: "fraud-alert",
        title: "Place a fraud alert",
        details:
          "Contact one bureau and it must tell the other two. An alert is free, lasts one year and can be renewed.",
      },
      {
        id: "report-ftc",
        title: "Report it at IdentityTheft.gov",
        details:
          "You get an official identity theft report and a recovery plan. Save a copy, as you will need it later.",
      },
      {
        id: "police-report",
        title: "Consider a police report",
        details:
          "Some companies ask for one. Bring your identity theft report and photo ID.",
      },
    ],
  },
  {
    title: "Then stop new damage",
    steps: [
      {
        id: "freeze",
        title: "Freeze your credit at all three bureaus",
        details:
          "A freeze is free and stops most new accounts being opened in your name. You must ask each bureau.",
      },
      {
        id: "dispute",
        title: "Dispute the accounts that are not yours",
        details:
          "Get your reports from AnnualCreditReport.com and send each bureau a copy of your identity theft report.",
      },
      {
        id: "passwords",
        title: "Change your passwords",
        details:
          "Start with email and banking. Turn on two-step sign-in where you can.",
      },
    ],
  },
  {
    title: "Keep watching",
    steps: [
      {
        id: "extended-alert",
        title: "Ask for an extended fraud alert",
        details:
          "It lasts seven years. You need an FTC identity theft report or a police report.",
      },
      {
        id: "statements",
        title: "Check your mail and statements",
        details:
          "Look for bills, cards or collection letters you do not recognize.",
      },
      {
        id: "tax-pin",
        title: "Get an IRS Identity Protection PIN",
        details:
          "It helps stop someone filing a tax return with your Social Security number.",
      },
    ],
  },
];

const STEP_COUNT = PHASES.reduce((sum, phase) => sum + phase.steps.length, 0);

const CONTACTS = [
  { name: "IdentityTheft.gov (FTC)", url: "https://www.identitytheft.gov/" },
  {
    name: "Equifax fraud alerts",
    url: "https://www.equifax.com/personal/credit-report-services/credit-fraud-alerts/",
  },
  {
    name: "Experian fraud alerts",
    url: "https://www.experian.com/help/fraud-alert/",
  },
  { name: "TransUnion help", url: "https://www.transunion.com/credit-help" },
  {
    name: "AnnualCreditReport.com",
    url: "https://www.annualcreditreport.com/",
  },
  {
    name: "IRS identity theft help",
    url: "https://www.irs.gov/identity-theft-central",
  },
];

function Checklist() {
  const [done, setDone] = useState<readonly string[]>([]);
  const toggle = (id: string) =>
    setDone(
      done.includes(id) ? done.filter((item) => item !== id) : [...done, id],
    );
  return (
    <>
      <Note>
        {`${done.length} of ${STEP_COUNT} steps ticked. Ticks are not saved when you leave this screen.`}
      </Note>
      {PHASES.map((phase) => (
        <Section key={phase.title} title={phase.title}>
          {phase.steps.map((step) => (
            <CheckRow
              key={step.id}
              label={step.title}
              detail={step.details}
              checked={done.includes(step.id)}
              onToggle={() => toggle(step.id)}
            />
          ))}
        </Section>
      ))}
    </>
  );
}

function describeAccount(account: ReportedFraudAccount): string {
  const facts = [account.type, account.status].map((fact) =>
    fact.replace(/_/g, " "),
  );
  if (account.amountOwed !== undefined) {
    facts.push(formatDollars(account.amountOwed));
  }
  return facts.join(", ");
}

function ReportedAccounts() {
  const [accounts, setAccounts] = useState<ReportedFraudAccount[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  const load = useCallback(async () => {
    setHasFailed(false);
    const response = await identityTheftApi.getReportedAccounts();
    if (response.success && response.data?.accounts) {
      setAccounts(response.data.accounts);
    } else {
      setHasFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (hasFailed) {
    return (
      <ErrorPanel
        message="We could not load the accounts you have reported."
        onRetry={() => void load()}
      />
    );
  }
  if (!accounts) return <LoadingPanel message="Loading reported accounts..." />;
  return (
    <Section title="Accounts recorded as fraud">
      {accounts.length === 0 ? (
        <Body>
          None are recorded. You cannot add one here yet, so keep your own list
          of each company, date and reference number.
        </Body>
      ) : (
        accounts.map((account) => (
          <Fact
            key={account.id}
            label={account.creditor}
            value={describeAccount(account)}
          />
        ))
      )}
    </Section>
  );
}

export default function IdentityTheftScreen() {
  return (
    <Screen header={<ScreenHeader title="Identity theft checklist" />}>
      <Body>
        What to do if someone has used your details. Work from the top.
      </Body>
      <Checklist />
      <Section title="In this app">
        <LinkRow
          title="Credit freeze"
          detail="Links to each bureau, and your own record"
          onPress={() => router.push("/credit-builder/freeze")}
        />
        <LinkRow
          title="Start a dispute"
          detail="For an account that is not yours"
          onPress={() => router.push("/dispute/create")}
        />
      </Section>
      <ReportedAccounts />
      <Section title="Who to contact">
        {CONTACTS.map((contact) => (
          <ExternalLink
            key={contact.url}
            title={contact.name}
            url={contact.url}
          />
        ))}
      </Section>
    </Screen>
  );
}
