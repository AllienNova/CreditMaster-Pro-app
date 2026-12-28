/**
 * Writes pay-for-delete scripts through POST /api/credit-repair/negotiate.
 *
 * The scripts are signed from the reader's profile, offer the percentage
 * chosen here, and claim hardship only when the box is ticked.
 */

"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { localCalendarDate } from "@/lib/letters/letter-parts";
import {
  BODY_CLASS,
  ErrorPanel,
  Field,
  formatDollars,
  HEADING_CLASS,
  PANEL_CLASS,
  parseAmount,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/components/credit/ScreenParts";

interface Scripts {
  phoneScript: string;
  emailScript: string;
  letterScript: string;
}

interface Failure {
  message: string;
  needsProfile: boolean;
}

class RefusedError extends Error {
  constructor(message: string, readonly needsProfile: boolean) {
    super(message);
  }
}

const COULD_NOT_WRITE =
  "We could not write your scripts. Try again in a moment.";

const TABS = [
  { key: "phoneScript", label: "Phone call", file: "phone-script.txt" },
  { key: "emailScript", label: "Email", file: "email.txt" },
  { key: "letterScript", label: "Letter", file: "letter.txt" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

const EMPTY_FORM = {
  agency: "",
  creditor: "",
  reference: "",
  original: "",
  current: "",
  offer: "40",
  hardship: false,
};

type TextField = Exclude<keyof typeof EMPTY_FORM, "hardship">;

/** The API rounds the offer to whole dollars and takes a whole percentage. */
function offerFrom(form: typeof EMPTY_FORM): number | null {
  const percent = parseAmount(form.offer);
  const valid = percent !== null && Number.isInteger(percent) && percent >= 1 && percent <= 100;
  return valid ? percent : null;
}

async function requestScripts(form: typeof EMPTY_FORM): Promise<Scripts> {
  const response = await fetch("/api/credit-repair/negotiate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      collectionId: form.reference,
      collectionAgency: form.agency,
      originalCreditor: form.creditor,
      originalBalance: parseAmount(form.original) ?? undefined,
      currentBalance: parseAmount(form.current),
      targetSettlement: offerFrom(form),
      financialHardship: form.hardship,
      letterDate: localCalendarDate(new Date()),
    }),
  });
  const body = (await response.json()) as {
    data?: { negotiation?: { scripts?: Scripts } };
    error?: string;
    reason?: string;
  };
  if (!response.ok) {
    const readable = response.status === 400 || response.status === 422;
    throw new RefusedError(
      readable && body.error ? body.error : COULD_NOT_WRITE,
      body.reason === "profile_incomplete",
    );
  }
  const scripts = body.data?.negotiation?.scripts;
  if (!scripts) throw new Error("The response had no scripts");
  return scripts;
}

function ScriptsView({ scripts }: { scripts: Scripts }) {
  const [active, setActive] = useState<TabKey>("phoneScript");
  const [copyResult, setCopyResult] = useState("");
  const tab = TABS.find((t) => t.key === active) ?? TABS[0];
  const text = scripts[active];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyResult("Copied.");
    } catch {
      setCopyResult("Could not copy. Select the text instead.");
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = tab.file;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mt-4 space-y-4">
      <p className={BODY_CLASS}>
        Read it before you use it and change anything that is not true for you.
        Fill in the parts in square brackets.
      </p>
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={t.key === active}
            onClick={() => {
              setActive(t.key);
              setCopyResult("");
            }}
            className={
              t.key === active ? PRIMARY_BUTTON_CLASS : SECONDARY_BUTTON_CLASS
            }
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        role="region"
        aria-label={`${tab.label} text`}
        tabIndex={0}
        className="max-h-96 overflow-y-auto rounded-lg bg-gray-50 p-4 dark:bg-slate-900"
      >
        <pre className="whitespace-pre-wrap font-sans text-sm text-gray-900 dark:text-white">
          {text}
        </pre>
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={copy} className={SECONDARY_BUTTON_CLASS}>
          Copy
        </button>
        <button
          type="button"
          onClick={download}
          className={SECONDARY_BUTTON_CLASS}
        >
          Download
        </button>
      </div>
      <p role="status" className={BODY_CLASS}>
        {copyResult}
      </p>
    </div>
  );
}

export default function PayForDeleteNegotiator() {
  const [form, setForm] = useState(EMPTY_FORM);
  const [scripts, setScripts] = useState<Scripts | null>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  const set = (field: TextField) => (value: string) =>
    setForm({ ...form, [field]: value });
  const balance = parseAmount(form.current);
  const offer = offerFrom(form);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!balance || !offer) return;
    setLoading(true);
    setFailure(null);
    try {
      setScripts(await requestScripts(form));
    } catch (error) {
      setFailure(
        error instanceof RefusedError
          ? { message: error.message, needsProfile: error.needsProfile }
          : { message: COULD_NOT_WRITE, needsProfile: false },
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <section className={PANEL_CLASS}>
        <h2 className={HEADING_CLASS}>Collection details</h2>
        <form onSubmit={submit} className="mt-4 space-y-4">
          <Field label="Collection agency" value={form.agency} onChange={set("agency")} required />
          <Field label="Original creditor" value={form.creditor} onChange={set("creditor")} required />
          <Field label="Account or reference number" value={form.reference} onChange={set("reference")} required />
          <Field label="Original balance ($, optional)" type="number" min={0} value={form.original} onChange={set("original")} />
          <Field label="Current balance ($)" type="number" min={1} value={form.current} onChange={set("current")} required />
          <Field label="Your offer (% of the balance)" type="number" min={1} max={100} value={form.offer} onChange={set("offer")} required />
          {balance !== null && balance > 0 && offer !== null && (
            <p className="text-sm text-gray-900 dark:text-white">
              Your offer is {formatDollars(Math.round((balance * offer) / 100))}.
            </p>
          )}
          <label className="flex min-h-11 items-start gap-3 text-sm text-gray-900 dark:text-white">
            <input
              type="checkbox"
              checked={form.hardship}
              onChange={(event) =>
                setForm({ ...form, hardship: event.target.checked })
              }
              className="mt-0.5 h-5 w-5 accent-emerald-700"
            />
            <span>
              Say that I am in financial hardship. Tick this only if it is true.
            </span>
          </label>
          <button type="submit" disabled={loading} className={PRIMARY_BUTTON_CLASS}>
            {loading ? "Writing..." : "Write my scripts"}
          </button>
          {failure && <ErrorPanel message={failure.message} />}
          {failure?.needsProfile && (
            <Link href="/settings/profile" className={SECONDARY_BUTTON_CLASS}>
              Open my profile
            </Link>
          )}
        </form>
      </section>

      <section className={PANEL_CLASS}>
        <h2 className={HEADING_CLASS}>Your scripts</h2>
        {scripts ? (
          <ScriptsView scripts={scripts} />
        ) : (
          <p className={`mt-2 ${BODY_CLASS}`}>
            Fill in the details to get a phone script, an email and a letter.
          </p>
        )}
      </section>

      <section className={`${PANEL_CLASS} lg:col-span-2`}>
        <h2 className={HEADING_CLASS}>Before you pay</h2>
        <ul className={`mt-3 list-disc space-y-2 pl-5 ${BODY_CLASS}`}>
          <li>Get the agreement in writing before you send money.</li>
          <li>Keep proof of payment.</li>
          <li>Check your reports afterwards to see that the item is gone.</li>
          <li>
            An old debt may be past the deadline to sue. In some states a
            payment can restart that deadline, so check first.
          </li>
        </ul>
      </section>
    </div>
  );
}
