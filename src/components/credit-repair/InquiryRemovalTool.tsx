/**
 * Writes a dispute letter for a hard inquiry the reader did not authorize.
 *
 * The letter goes to the credit bureau, which has the legal duty to
 * investigate. It is built in the browser from what the reader typed, and
 * leaves brackets for anything they did not.
 *
 * Sources: 15 U.S.C. 1681b(a) (permissible purposes) and 1681i(a)(1), (5)
 * (free reinvestigation, usually within 30 days; items that are inaccurate or
 * cannot be verified are deleted or corrected).
 */

"use client";

import { useState, type FormEvent } from "react";
import {
  BODY_CLASS,
  Field,
  HEADING_CLASS,
  PANEL_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";

interface Inquiry {
  id: number;
  company: string;
  /** ISO calendar date, as the date input gives it. */
  date: string;
}

const formatDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

export function buildInquiryLetter({ company, date }: Inquiry): string {
  return `[Your name]
[Your address]
[City, State ZIP]
[Today's date]

[Credit bureau name and dispute address]

Re: Dispute of a hard inquiry I did not authorize

To whom it may concern:

My credit report shows a hard inquiry from ${company} dated ${formatDay(date)}. I did not apply for credit with this company and did not authorize it to obtain my report.

Under section 604 of the Fair Credit Reporting Act, a company may obtain a consumer report only for a permissible purpose. I dispute this inquiry and ask you to investigate it under section 611. If it is inaccurate or cannot be verified, please delete it and send me the result in writing.

I have enclosed a copy of my report with the inquiry marked, and proof of my identity.

Sincerely,
[Your signature]
[Your name]`;
}

function downloadText(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function InquiryItem({
  inquiry,
  onRemove,
}: {
  inquiry: Inquiry;
  onRemove: () => void;
}) {
  const letter = buildInquiryLetter(inquiry);
  const [copyResult, setCopyResult] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(letter);
      setCopyResult("Letter copied.");
    } catch {
      setCopyResult("Could not copy. Select the letter text instead.");
    }
  };
  return (
    <li className={PANEL_CLASS}>
      <h3 className={SUBHEADING_CLASS}>{inquiry.company}</h3>
      <p className={BODY_CLASS}>Inquiry date: {formatDay(inquiry.date)}</p>
      <details className="mt-3">
        <summary className="cursor-pointer py-2 text-sm font-medium text-emerald-700">
          Read the letter
        </summary>
        <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-gray-50 p-4 font-sans text-sm text-gray-900 dark:bg-slate-900 dark:text-white">
          {letter}
        </pre>
      </details>
      <div className="mt-3 flex flex-wrap gap-3">
        <button
          type="button"
          className={PRIMARY_BUTTON_CLASS}
          onClick={() => downloadText(letter, "inquiry-dispute-letter.txt")}
        >
          Download letter
        </button>
        <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={copy}>
          Copy letter
        </button>
        <button
          type="button"
          className={SECONDARY_BUTTON_CLASS}
          onClick={onRemove}
          aria-label={`Remove ${inquiry.company} from this list`}
        >
          Remove from list
        </button>
      </div>
      <p role="status" className={`mt-2 ${BODY_CLASS}`}>
        {copyResult}
      </p>
    </li>
  );
}

export default function InquiryRemovalTool() {
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [company, setCompany] = useState("");
  const [date, setDate] = useState("");
  const [nextId, setNextId] = useState(1);

  const add = (event: FormEvent) => {
    event.preventDefault();
    if (!company.trim() || !date) return;
    setInquiries([...inquiries, { id: nextId, company: company.trim(), date }]);
    setNextId(nextId + 1);
    setCompany("");
    setDate("");
  };

  return (
    <div className="space-y-6">
      <section className={PANEL_CLASS}>
        <h2 className={HEADING_CLASS}>Add an inquiry you did not authorize</h2>
        <p className={`mt-1 ${BODY_CLASS}`}>
          Copy the company name and date from your credit report. An inquiry you
          did authorize is accurate, so a dispute will not remove it.
        </p>
        <form
          onSubmit={add}
          className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end"
        >
          <Field label="Company name" value={company} onChange={setCompany} required />
          <Field label="Inquiry date" type="date" value={date} onChange={setDate} required />
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            Write a letter
          </button>
        </form>
      </section>

      <section>
        <h2 className={HEADING_CLASS}>Your letters</h2>
        {inquiries.length === 0 ? (
          <p className={`mt-2 ${BODY_CLASS}`}>
            Nothing here yet. Letters stay on this page only until you leave it.
          </p>
        ) : (
          <ul className="mt-4 space-y-4">
            {inquiries.map((inquiry) => (
              <InquiryItem
                key={inquiry.id}
                inquiry={inquiry}
                onRemove={() =>
                  setInquiries(inquiries.filter((i) => i.id !== inquiry.id))
                }
              />
            ))}
          </ul>
        )}
      </section>

      <section className={PANEL_CLASS}>
        <h2 className={HEADING_CLASS}>What happens next</h2>
        <ol className={`mt-3 list-decimal space-y-2 pl-5 ${BODY_CLASS}`}>
          <li>Fill in the brackets and sign the letter.</li>
          <li>
            Send it to each bureau that shows the inquiry. Certified mail gives
            you proof of the date.
          </li>
          <li>
            The bureau usually has 30 days to investigate, and tells you the
            result in writing.
          </li>
          <li>
            If you think someone used your identity, report it at{" "}
            <a
              href="https://www.identitytheft.gov"
              className="font-medium text-emerald-700 underline"
            >
              IdentityTheft.gov
            </a>
            .
          </li>
        </ol>
      </section>
    </div>
  );
}
