"use client";

/**
 * Identity theft checklist. Ticks last only while the page is open, because
 * nothing stores them, and the page says so. Reported accounts are real rows
 * from /api/credit-builder/identity-theft/accounts.
 */

import { useCallback, useEffect, useState } from "react";
import {
  BODY_CLASS,
  ErrorPanel,
  HEADING_CLASS,
  LoadingPanel,
  PageHeader,
  PANEL_CLASS,
  PRIMARY_BUTTON_CLASS,
} from "@/components/credit/ScreenParts";

interface ReportedAccount {
  id: string;
  type: string;
  creditor: string;
  amountOwed?: number;
  status: string;
}

interface RecoveryStep {
  id: string;
  title: string;
  details: string;
}

/** Follows IdentityTheft.gov and consumer.ftc.gov on freezes and alerts. */
const PHASES: ReadonlyArray<{ title: string; steps: readonly RecoveryStep[] }> = [
  {
    title: "Do these first",
    steps: [
      {
        id: "call-companies",
        title: "Call the companies where fraud happened",
        details: "Ask for the fraud department. Have the account closed or frozen, then change its password and PIN.",
      },
      {
        id: "fraud-alert",
        title: "Place a fraud alert",
        details: "Contact one bureau and it must tell the other two. An alert is free, lasts one year and can be renewed.",
      },
      {
        id: "report-ftc",
        title: "Report it at IdentityTheft.gov",
        details: "You get an official identity theft report and a recovery plan. Save a copy, as you will need it later.",
      },
      {
        id: "police-report",
        title: "Consider a police report",
        details: "Some companies ask for one. Bring your identity theft report and photo ID.",
      },
    ],
  },
  {
    title: "Then stop new damage",
    steps: [
      {
        id: "freeze",
        title: "Freeze your credit at all three bureaus",
        details: "A freeze is free and stops most new accounts being opened in your name. You must ask each bureau.",
      },
      {
        id: "dispute",
        title: "Dispute the accounts that are not yours",
        details: "Get your reports from AnnualCreditReport.com and send each bureau a copy of your identity theft report.",
      },
      {
        id: "passwords",
        title: "Change your passwords",
        details: "Start with email and banking. Turn on two-step sign-in where you can.",
      },
    ],
  },
  {
    title: "Keep watching",
    steps: [
      {
        id: "extended-alert",
        title: "Ask for an extended fraud alert",
        details: "It lasts seven years. You need an FTC identity theft report or a police report.",
      },
      {
        id: "statements",
        title: "Check your mail and statements",
        details: "Look for bills, cards or collection letters you do not recognize.",
      },
      {
        id: "tax-pin",
        title: "Get an IRS Identity Protection PIN",
        details: "It helps stop someone filing a tax return with your Social Security number.",
      },
    ],
  },
];

const STEP_COUNT = PHASES.reduce((sum, phase) => sum + phase.steps.length, 0);

const CONTACTS = [
  { name: "IdentityTheft.gov (FTC)", href: "https://www.identitytheft.gov/" },
  { name: "Equifax fraud alerts", href: "https://www.equifax.com/personal/credit-report-services/credit-fraud-alerts/" },
  { name: "Experian fraud alerts", href: "https://www.experian.com/help/fraud-alert/" },
  { name: "TransUnion help", href: "https://www.transunion.com/credit-help" },
  { name: "AnnualCreditReport.com", href: "https://www.annualcreditreport.com/" },
  { name: "IRS identity theft help", href: "https://www.irs.gov/identity-theft-central" },
];

function Checklist() {
  const [done, setDone] = useState<readonly string[]>([]);
  const toggle = (id: string) =>
    setDone(done.includes(id) ? done.filter((item) => item !== id) : [...done, id]);

  return (
    <>
      <p role="status" className={BODY_CLASS}>
        {done.length} of {STEP_COUNT} steps ticked. Ticks are not saved when you
        leave this page.
      </p>
      {PHASES.map((phase) => (
        <section key={phase.title} className={PANEL_CLASS}>
          <h2 className={HEADING_CLASS}>{phase.title}</h2>
          <ul className="mt-4 space-y-4">
            {phase.steps.map((step) => (
              <li key={step.id} className="flex gap-3">
                <input
                  id={step.id}
                  type="checkbox"
                  checked={done.includes(step.id)}
                  onChange={() => toggle(step.id)}
                  aria-describedby={`${step.id}-details`}
                  className="mt-0.5 h-6 w-6 shrink-0"
                />
                <div>
                  <label
                    htmlFor={step.id}
                    className="font-medium text-gray-900 dark:text-white"
                  >
                    {step.title}
                  </label>
                  <p id={`${step.id}-details`} className={`mt-1 ${BODY_CLASS}`}>
                    {step.details}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function ReportedAccounts() {
  const [accounts, setAccounts] = useState<ReportedAccount[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  const load = useCallback(async () => {
    setHasFailed(false);
    try {
      const response = await fetch("/api/credit-builder/identity-theft/accounts");
      if (!response.ok) throw new Error("Could not load reported accounts");
      const data: { accounts?: ReportedAccount[] } = await response.json();
      setAccounts(data.accounts ?? []);
    } catch {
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
  if (!accounts) return <LoadingPanel label="Loading reported accounts..." />;
  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>Accounts recorded as fraud</h2>
      {accounts.length === 0 ? (
        <p className={`mt-2 ${BODY_CLASS}`}>
          None are recorded. You cannot add one here yet, so keep your own list
          of each company, date and reference number.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-gray-200 dark:divide-slate-700">
          {accounts.map((account) => (
            <li key={account.id} className="py-3">
              <p className="font-medium text-gray-900 dark:text-white">
                {account.creditor}
              </p>
              <p className={BODY_CLASS}>
                {account.type.replaceAll("_", " ")},{" "}
                {account.status.replaceAll("_", " ")}
                {account.amountOwed !== undefined &&
                  `, $${account.amountOwed.toLocaleString("en-US")}`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function IdentityTheftPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader
        title="Identity theft checklist"
        back={{ href: "/credit-builder", label: "credit builder" }}
      >
        What to do if someone has used your details. Work from the top.
      </PageHeader>
      <a
        href="https://www.identitytheft.gov/"
        target="_blank"
        rel="noopener noreferrer"
        className={PRIMARY_BUTTON_CLASS}
      >
        Report it at IdentityTheft.gov (opens in a new tab)
      </a>
      <Checklist />
      <ReportedAccounts />
      <section className={PANEL_CLASS}>
        <h2 className={HEADING_CLASS}>Who to contact</h2>
        <ul className="mt-3">
          {CONTACTS.map((contact) => (
            <li key={contact.href}>
              <a
                href={contact.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center text-sm font-medium text-emerald-700 underline"
              >
                {contact.name} (opens in a new tab)
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
