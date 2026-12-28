"use client";

/**
 * Plain guidance for federal student loans. The earlier page claimed a link to
 * federal loan systems that does not exist, ignored uploaded files, and treated
 * every reader as being in default. It now asks, and links to official sources.
 */

import { useState } from "react";
import {
  BODY_CLASS,
  HEADING_CLASS,
  PageHeader,
  PANEL_CLASS,
  SECONDARY_BUTTON_CLASS,
  SUBHEADING_CLASS,
  ToolLinks,
} from "@/components/credit/ScreenParts";

type LoanSituation = "default" | "not-default" | "unsure";

const ANSWERS: ReadonlyArray<{ value: LoanSituation; label: string }> = [
  { value: "default", label: "Yes, in default" },
  { value: "not-default", label: "No" },
  { value: "unsure", label: "I am not sure" },
];

interface LoanOption {
  title: string;
  body: string;
  link: { href: string; label: string };
}

const DEFAULT_HELP = {
  href: "https://studentaid.gov/manage-loans/default/get-out",
  label: "Read the official steps",
};

/** 34 CFR 685.211(f) covers rehabilitation; 685.220(d) covers consolidation. */
const OPTIONS: Record<LoanSituation, readonly LoanOption[]> = {
  default: [
    {
      title: "Rehabilitate the loan",
      body: "You agree a monthly amount based on your finances and make a set run of on-time payments. When you finish, the default itself is removed from your credit history. Earlier late payments can remain.",
      link: DEFAULT_HELP,
    },
    {
      title: "Combine it into a new Direct Loan",
      body: "You may be able to consolidate a defaulted loan once you have made repayment arrangements. A court judgment or wage garnishment can rule this out.",
      link: DEFAULT_HELP,
    },
  ],
  "not-default": [
    {
      title: "Compare repayment plans",
      body: "If the payment is hard to keep up with, ask your servicer about a different plan before you miss one.",
      link: {
        href: "https://studentaid.gov/loan-simulator/",
        label: "Open the official loan simulator",
      },
    },
    {
      title: "Check public service forgiveness",
      body: "If you work full time for a government body or a qualifying nonprofit, your payments may count toward forgiveness.",
      link: {
        href: "https://studentaid.gov/pslf/",
        label: "Check your employer",
      },
    },
  ],
  unsure: [
    {
      title: "Look up your loan status",
      body: "Your studentaid.gov account lists every federal loan you have, who services it and whether it is in default. Private loans are not listed there.",
      link: {
        href: "https://studentaid.gov/",
        label: "Go to studentaid.gov",
      },
    },
  ],
};

const RELATED_TOOLS = [
  {
    href: "/student-loans",
    icon: "document-text",
    title: "Your student loans",
    description: "See the loans tracked in your account.",
  },
  {
    href: "/disputes/student-loans",
    icon: "exclamation",
    title: "Dispute a loan error",
    description: "Draft a letter about something your servicer got wrong.",
  },
];

function LoanOptions({ situation }: { situation: LoanSituation }) {
  return (
    <section aria-live="polite" className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>What you can do</h2>
      <ul className="mt-4 space-y-5">
        {OPTIONS[situation].map(({ title, body, link }) => (
          <li key={title}>
            <h3 className={SUBHEADING_CLASS}>{title}</h3>
            <p className={`mt-1 ${BODY_CLASS}`}>{body}</p>
            <a
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-emerald-700 underline"
            >
              {link.label} (opens in a new tab)
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function StudentLoanGuidePage() {
  const [situation, setSituation] = useState<LoanSituation | null>(null);

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader title="Student loan guide">
        Answer one question to see your options for federal loans. We are not
        connected to federal loan records, so we cannot look up your status.
      </PageHeader>
      <section className={PANEL_CLASS}>
        <h2 id="loan-question" className={HEADING_CLASS}>
          Are any of your federal loans in default?
        </h2>
        <div
          role="group"
          aria-labelledby="loan-question"
          className="mt-4 flex flex-wrap gap-3"
        >
          {ANSWERS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={situation === value}
              onClick={() => setSituation(value)}
              className={`${SECONDARY_BUTTON_CLASS} aria-pressed:border-emerald-600 aria-pressed:text-emerald-800`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>
      {situation && <LoanOptions situation={situation} />}
      <section>
        <h2 className={`mb-4 ${HEADING_CLASS}`}>Related tools</h2>
        <ToolLinks tools={RELATED_TOOLS} />
      </section>
    </div>
  );
}
