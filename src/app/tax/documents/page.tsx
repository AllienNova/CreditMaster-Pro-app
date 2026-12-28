"use client";

/**
 * The caller's own tax documents: upload, check what was read, delete.
 */

import { useCallback, useEffect, useState } from "react";
import { TaxDocumentUpload } from "@/components/tax";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { formatExactMoney } from "../_components/format";
import {
  CARD,
  HEADING,
  INPUT,
  LABEL,
  LINK,
  MUTED,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
} from "../_components/styles";
import { RequestError } from "../_components/TaxMessages";
import { useTaxRequest } from "../_components/useTaxRequest";

interface TaxDocument {
  id: string;
  documentType: string;
  documentName: string;
  taxYear: number;
  isVerified: boolean;
  createdAt: string;
  extractedData?: { fields?: Record<string, unknown> } | null;
}

const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  w2: "W-2",
  "1099_div": "1099-DIV",
  "1099_int": "1099-INT",
  "1099_b": "1099-B",
  "1099_nec": "1099-NEC",
  "1099_misc": "1099-MISC",
  "1099_r": "1099-R",
  "1098": "1098",
  "1098_e": "1098-E",
  charitable_receipt: "Donation receipt",
  "1099_g": "1099-G",
  "1099_ssa": "SSA-1099",
  k1: "Schedule K-1",
  "1098_t": "1098-T",
  "5498": "5498",
  medical_receipt: "Medical receipt",
  property_tax: "Property tax statement",
  business_expense: "Business receipt",
};

const YEARS_SHOWN = 5;

/** Amounts only: names and tax ID numbers do not belong on a list page. */
function readAmounts(document: TaxDocument): [string, number][] {
  return Object.entries(document.extractedData?.fields ?? {})
    .filter(
      (entry): entry is [string, number] =>
        typeof entry[1] === "number" && !/rate|percent|year/i.test(entry[0]),
    )
    .map(([key, value]) => [
      key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()),
      value,
    ]);
}

export default function TaxDocumentsPage() {
  const [thisYear] = useState(() => new Date().getFullYear());
  const [year, setYear] = useState(thisYear);
  const [showUpload, setShowUpload] = useState(false);
  const [toDelete, setToDelete] = useState<TaxDocument | null>(null);
  const list = useTaxRequest<{ documents: TaxDocument[] }>();
  const change = useTaxRequest<{ success: boolean }>();
  const { send } = list;

  const load = useCallback(
    () => void send(`/api/tax/documents?year=${year}`),
    [send, year],
  );
  useEffect(load, [load]);

  const markChecked = async (id: string) => {
    if (await change.post(`/api/tax/documents/${id}/verify`, {})) load();
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    const deleted = await change.send(`/api/tax/documents/${toDelete.id}`, {
      method: "DELETE",
    });
    setToDelete(null);
    if (deleted) load();
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900">
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
              Tax documents
            </h1>
            <p className={`mt-1 ${MUTED}`}>
              Upload a W-2, 1099, 1098 or receipt, then check the amounts we
              read from it.
            </p>
          </div>
          <button
            type="button"
            aria-expanded={showUpload}
            onClick={() => setShowUpload((open) => !open)}
            className={PRIMARY_BUTTON}
          >
            {showUpload ? "Close upload" : "Upload a document"}
          </button>
        </div>

        {showUpload && (
          <section aria-labelledby="upload" className={CARD}>
            <h2 id="upload" className={`mb-4 ${HEADING}`}>
              Upload for {year}
            </h2>
            <TaxDocumentUpload taxYear={year} onUploadComplete={load} />
          </section>
        )}

        <div className="max-w-xs">
          <label htmlFor="document-year" className={LABEL}>
            Tax year
          </label>
          <select
            id="document-year"
            value={year}
            onChange={(event) => setYear(Number(event.target.value))}
            className={INPUT}
          >
            {Array.from({ length: YEARS_SHOWN }, (_, i) => thisYear - i).map(
              (option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ),
            )}
          </select>
        </div>

        {change.error && <RequestError message={change.error} />}
        {list.isLoading && (
          <p role="status" className={MUTED}>
            Loading documents...
          </p>
        )}
        {list.error && <RequestError message={list.error} onRetry={load} />}
        {list.data && (
          <DocumentList
            year={year}
            documents={list.data.documents}
            isBusy={change.isLoading}
            onChecked={markChecked}
            onDelete={setToDelete}
          />
        )}
      </div>

      <ConfirmDialog
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete this document?"
        message={`${toDelete?.documentName ?? ""} will be removed. You cannot undo this.`}
        confirmText="Delete"
        isLoading={change.isLoading}
      />
    </div>
  );
}

interface DocumentListProps {
  year: number;
  documents: TaxDocument[];
  isBusy: boolean;
  onChecked: (id: string) => void;
  onDelete: (document: TaxDocument) => void;
}

function DocumentList({
  year,
  documents,
  isBusy,
  onChecked,
  onDelete,
}: DocumentListProps) {
  if (documents.length === 0) {
    return (
      <section className={CARD}>
        <h2 className={HEADING}>No documents for {year}</h2>
        <p className={`mt-2 ${MUTED}`}>
          Documents you upload for {year} will be listed here.
        </p>
      </section>
    );
  }
  return (
    <section aria-labelledby="documents" className={CARD}>
      <h2 id="documents" className={HEADING}>
        {year} documents
      </h2>
      <ul className="mt-4 divide-y divide-gray-200 dark:divide-slate-700">
        {documents.map((document) => {
          const amounts = readAmounts(document);
          return (
            <li key={document.id} className="py-4">
              <h3 className="break-words font-medium text-gray-900 dark:text-white">
                {document.documentName}
              </h3>
              <p className={MUTED}>
                {DOCUMENT_TYPE_LABELS[document.documentType] ??
                  "Type not recognized"}
                , uploaded {new Date(document.createdAt).toLocaleDateString()}.{" "}
                {document.isVerified ? "No check needed" : "Needs a check"}
              </p>
              {amounts.length > 0 ? (
                <details className="mt-2">
                  <summary
                    aria-label={`Amounts we read from ${document.documentName}`}
                    className={`cursor-pointer text-sm ${LINK}`}
                  >
                    Amounts we read
                  </summary>
                  <dl className="mt-2 space-y-1">
                    {amounts.map(([label, value]) => (
                      <div key={label} className="flex justify-between gap-4">
                        <dt className={MUTED}>{label}</dt>
                        <dd className="text-sm font-medium text-gray-900 dark:text-white">
                          {formatExactMoney(value)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </details>
              ) : (
                <p className={`mt-1 ${MUTED}`}>
                  We could not read any amounts from this document.
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-3">
                {!document.isVerified && amounts.length > 0 && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onChecked(document.id)}
                    aria-label={`Amounts are right for ${document.documentName}`}
                    className={SECONDARY_BUTTON}
                  >
                    Amounts are right
                  </button>
                )}
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onDelete(document)}
                  aria-label={`Delete ${document.documentName}`}
                  className={SECONDARY_BUTTON}
                >
                  Delete
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
