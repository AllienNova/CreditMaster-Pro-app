"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  StepGate,
  StepHeading,
  StepNav,
} from "@/components/onboarding/StepShell";
import {
  CARD,
  INPUT,
  PRIMARY_BUTTON,
  choiceClass,
} from "@/components/onboarding/step-styles";
import {
  EMPTY_PAYDAY,
  PAY_FREQUENCIES,
  formatPayDate,
  isPaydayStarted,
  paydayProblem,
  readPayday,
  savePayday,
  todayLocal,
  type Payday,
} from "@/components/onboarding/payday";
import { useOnboardingStep } from "@/components/onboarding/useOnboardingStep";
import {
  connectBankWithPlaid,
  PlaidLinkCancelled,
} from "@/lib/plaid/open-plaid-link";

const LINK =
  "font-medium text-emerald-700 underline underline-offset-2 dark:text-emerald-300";
const FIELD_LABEL =
  "mb-2 block text-sm font-medium text-gray-700 dark:text-slate-200";
const FIELD = `${INPUT} border-gray-300 dark:border-slate-600`;

interface BankInfo {
  name: string;
  mask: string;
}

function readBankInfo(value: unknown): BankInfo | null {
  if (typeof value !== "object" || value === null) return null;
  const { name, mask } = value as Record<string, unknown>;
  if (typeof name !== "string") return null;
  return { name, mask: typeof mask === "string" ? mask : "" };
}

function BankCard({
  bank,
  onConnected,
}: {
  bank: BankInfo | null;
  onConnected: (bank: BankInfo) => void;
}) {
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setConnecting(true);
    setError(null);
    try {
      const result = await connectBankWithPlaid();
      onConnected({
        name: result.institutionName,
        mask: result.mask ? `ending in ${result.mask}` : "",
      });
    } catch (err: unknown) {
      if (err instanceof PlaidLinkCancelled) return;
      setError(
        err instanceof Error
          ? err.message
          : "The bank connection failed. Try again.",
      );
    } finally {
      setConnecting(false);
    }
  };

  return (
    <section aria-labelledby="connect-bank" className={CARD}>
      <h2
        id="connect-bank"
        className="mb-2 text-lg font-semibold text-gray-900 dark:text-white"
      >
        Bank account
      </h2>
      <p className="mb-4 text-sm text-gray-600 dark:text-slate-300">
        Link a bank to see spending, bills and balances. You sign in with your
        bank through Plaid, so we never see your password. Access is read-only,
        and you can remove the link in Settings.
      </p>
      {bank ? (
        <p role="status" className="font-medium text-gray-900 dark:text-white">
          Connected: {bank.name} {bank.mask}
        </p>
      ) : (
        <button
          type="button"
          onClick={() => void connect()}
          disabled={connecting}
          className={PRIMARY_BUTTON}
        >
          {connecting ? "Connecting..." : "Connect a bank"}
        </button>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-600">
          {error}
        </p>
      )}
    </section>
  );
}

function PaydayCard({
  payday,
  saved,
  onChange,
}: {
  payday: Payday;
  saved: boolean;
  onChange: (payday: Payday) => void;
}) {
  const set = (field: keyof Payday) => (value: string) =>
    onChange({ ...payday, [field]: value });

  return (
    <section aria-labelledby="connect-payday" className={CARD}>
      <h2
        id="connect-payday"
        className="mb-2 text-lg font-semibold text-gray-900 dark:text-white"
      >
        Payday
      </h2>
      {saved ? (
        <p role="status" className="text-gray-700 dark:text-slate-200">
          Saved. Next payday: {formatPayDate(payday.nextPayDate)}. Change it on
          your{" "}
          <Link href="/financial/income" className={LINK}>
            income page
          </Link>
          .
        </p>
      ) : (
        <div className="space-y-6">
          <p className="text-sm text-gray-600 dark:text-slate-300">
            Add your pay schedule to see a countdown on your dashboard.
          </p>
          <fieldset>
            <legend className={FIELD_LABEL}>How often are you paid?</legend>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {PAY_FREQUENCIES.map((freq) => {
                const selected = payday.payFrequency === freq.id;
                return (
                  <button
                    key={freq.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => set("payFrequency")(selected ? "" : freq.id)}
                    className={`min-h-[44px] rounded-lg border-2 p-3 text-center font-medium text-gray-900 transition dark:text-white ${choiceClass(selected)}`}
                  >
                    {freq.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="grid gap-6 md:grid-cols-3">
            <div>
              <label htmlFor="nextPayDate" className={FIELD_LABEL}>
                Next payday
              </label>
              <input
                type="date"
                id="nextPayDate"
                value={payday.nextPayDate}
                min={todayLocal()}
                onChange={(e) => set("nextPayDate")(e.target.value)}
                className={FIELD}
              />
            </div>
            <div>
              <label htmlFor="incomeName" className={FIELD_LABEL}>
                Where it comes from
              </label>
              <input
                type="text"
                id="incomeName"
                value={payday.incomeName}
                onChange={(e) => set("incomeName")(e.target.value)}
                className={FIELD}
              />
            </div>
            <div>
              <label htmlFor="payAmount" className={FIELD_LABEL}>
                Amount after tax ($)
              </label>
              <input
                type="number"
                id="payAmount"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={payday.payAmount}
                onChange={(e) => set("payAmount")(e.target.value)}
                className={FIELD}
              />
            </div>
          </div>
          {isPaydayStarted(payday) && (
            <button
              type="button"
              onClick={() => onChange(EMPTY_PAYDAY)}
              className={`min-h-[44px] text-sm ${LINK}`}
            >
              Clear payday
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function ConnectForm({ step }: { step: ReturnType<typeof useOnboardingStep> }) {
  const router = useRouter();
  const { saved, saveDraft } = step;
  const [bankInfo, setBankInfo] = useState(() => readBankInfo(saved.bankInfo));
  const [payday, setPayday] = useState(() => readPayday(saved));
  const [paydaySaved, setPaydaySaved] = useState(saved.paydaySaved === true);
  const [paydayError, setPaydayError] = useState<string | null>(null);

  useEffect(() => {
    saveDraft({
      bankConnected: bankInfo !== null,
      bankInfo,
      ...payday,
      paydaySaved,
    });
  }, [bankInfo, payday, paydaySaved, saveDraft]);

  const handleContinue = async () => {
    const needsSave = !paydaySaved && isPaydayStarted(payday);
    const problem = needsSave ? paydayProblem(payday) : null;
    setPaydayError(problem);
    if (problem) return;

    const data = {
      bankConnected: bankInfo !== null,
      bankInfo,
      ...payday,
      paydaySaved: paydaySaved || needsSave,
    };
    const createIncome = async () => {
      if (!needsSave) return;
      await savePayday(payday);
      // Recorded at once: if the next save fails, trying again must not
      // create the same income twice.
      setPaydaySaved(true);
    };
    if (await step.completeStep(data, createIncome)) {
      router.push("/onboarding/complete");
    }
  };

  return (
    <div>
      <StepHeading title="Connect your accounts">
        All of this is optional. You can continue without it and add accounts
        later.
      </StepHeading>

      <div className="space-y-6">
        <BankCard bank={bankInfo} onConnected={setBankInfo} />
        <PaydayCard
          payday={payday}
          saved={paydaySaved}
          onChange={(next) => {
            setPaydayError(null);
            setPayday(next);
          }}
        />
        <section aria-labelledby="connect-credit" className={CARD}>
          <h2
            id="connect-credit"
            className="mb-2 text-lg font-semibold text-gray-900 dark:text-white"
          >
            Credit report
          </h2>
          <p className="text-sm text-gray-600 dark:text-slate-300">
            Fynvita can&apos;t get or read credit reports yet. If something on
            your own copy is wrong, you can{" "}
            <Link href="/disputes/new" className={LINK}>
              draft a dispute letter
            </Link>{" "}
            about it. You can get free copies at{" "}
            <a
              href="https://www.annualcreditreport.com"
              target="_blank"
              rel="noopener noreferrer"
              className={LINK}
            >
              annualcreditreport.com
            </a>
            .
          </p>
        </section>
      </div>

      <StepNav
        back={{ href: "/onboarding/goals" }}
        nextLabel="Continue"
        onNext={() => void handleContinue()}
        saving={step.saving}
        error={paydayError ?? step.saveError}
      />
    </div>
  );
}

export default function OnboardingConnectPage() {
  const step = useOnboardingStep(4);
  return (
    <StepGate
      status={step.status}
      title="Connect your accounts"
      onRetry={step.retry}
    >
      {() => <ConnectForm step={step} />}
    </StepGate>
  );
}
