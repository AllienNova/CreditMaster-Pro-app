"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Privacy settings, backed by the real privacy APIs:
 *   GET/POST /api/privacy/consent   — consent history (append-only ledger)
 *   GET      /api/privacy/export    — GDPR Art. 15 / CCPA access export
 *   POST     /api/privacy/delete    — GDPR Art. 17 erasure ({ confirm: "DELETE" })
 *
 * This page used to simulate a save with setTimeout + alert("saved!"), its
 * export and deletion buttons had no handlers, and analytics defaulted ON.
 * Every toggle now records consent immediately, and every consent defaults
 * to OFF until the user grants it.
 */

type ConsentType = "data_sharing" | "analytics" | "marketing" | "ai_processing";

interface ConsentRow {
  consentType: ConsentType;
  granted: boolean;
  timestamp: string;
}

const CONSENT_OPTIONS: Array<{
  type: ConsentType;
  title: string;
  description: string;
}> = [
  {
    type: "ai_processing",
    title: "AI-powered insights",
    description:
      "Let our AI analyze your accounts to generate coaching, budgets and dispute suggestions.",
  },
  {
    type: "analytics",
    title: "Product analytics",
    description: "Share anonymized usage data to help us improve Fynvita.",
  },
  {
    type: "marketing",
    title: "Product news and offers",
    description: "Receive emails about new features and relevant offers.",
  },
  {
    type: "data_sharing",
    title: "Share data with partners",
    description:
      "Allow sharing anonymized data with partners to match you with financial products. We never sell your data.",
  },
];

type LoadState = "loading" | "ready" | "error";

type ErasureOutcome = "deleted" | "refused" | "partial" | "unconfirmed";

/**
 * What a POST /api/privacy/delete answer says happened, from its HTTP status
 * (null when no answer arrived) and the `status` in the route's own body. A
 * 2xx without the route's "completed" is some other page's answer. Nothing was erased only when the route refused before erasing
 * (400, 403, 429) or the cascade rolled back ("failed"). "partial": the data
 * is gone, the sign-in is not. A 401 proves nothing: a deleted account
 * answers 401.
 */
function erasureOutcome(code: number | null, status: unknown): ErasureOutcome {
  if (code === null) return "unconfirmed";
  if (code >= 200 && code < 300) return status === "completed" ? "deleted" : "unconfirmed";
  if ([400, 403, 429].includes(code)) return "refused";
  // Only the route's own 500 carries a status worth reading; a gateway's
  // error page does not.
  if (code !== 500) return "unconfirmed";
  if (status === "failed") return "refused";
  if (status === "partial") return "partial";
  return "unconfirmed";
}

/** Drops this browser's session; the account may no longer exist. */
async function signOutHere() {
  try {
    await createClient().auth.signOut();
  } catch {
    /* nothing to keep: the session is being left either way */
  }
}

export default function PrivacySettingsPage() {
  const [consents, setConsents] = useState<Record<ConsentType, boolean>>({
    data_sharing: false,
    analytics: false,
    marketing: false,
    ai_processing: false,
  });
  const [loadState, setLoadState] = useState<LoadState>("loading");
  // One entry per consent type being saved: a type's switch stays disabled
  // until its own request ends, so its saves reach the ledger in order.
  const [pending, setPending] = useState<ReadonlySet<ConsentType>>(new Set());
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [dataDeleted, setDataDeleted] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deletionUnconfirmed, setDeletionUnconfirmed] = useState(false);

  const loadConsents = useCallback(async () => {
    setLoadState("loading");
    try {
      const res = await fetch("/api/privacy/consent");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { data?: { consents?: ConsentRow[] } };
      const rows = body.data?.consents ?? [];
      // Rows arrive newest first; the first row per type is the current state.
      const next: Record<ConsentType, boolean> = {
        data_sharing: false,
        analytics: false,
        marketing: false,
        ai_processing: false,
      };
      const seen = new Set<ConsentType>();
      for (const row of rows) {
        if (!seen.has(row.consentType) && row.consentType in next) {
          next[row.consentType] = row.granted;
          seen.add(row.consentType);
        }
      }
      setConsents(next);
      setLoadState("ready");
    } catch {
      setLoadState("error");
    }
  }, []);

  useEffect(() => {
    void loadConsents();
  }, [loadConsents]);

  const toggleConsent = async (type: ConsentType) => {
    const granted = !consents[type];
    setPending((prev) => new Set(prev).add(type));
    setNotice(null);
    setConsents((prev) => ({ ...prev, [type]: granted }));
    try {
      const res = await fetch("/api/privacy/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consentType: type, granted }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setNotice({ kind: "ok", text: "Preference saved." });
    } catch {
      // Roll back: never show a preference the server did not record.
      setConsents((prev) => ({ ...prev, [type]: !granted }));
      setNotice({
        kind: "error",
        text: "We couldn't save that preference. Please try again.",
      });
    } finally {
      setPending((prev) => {
        const next = new Set(prev);
        next.delete(type);
        return next;
      });
    }
  };

  const downloadData = async () => {
    setExporting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/privacy/export?format=json");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { data?: unknown };
      const blob = new Blob([JSON.stringify(body.data ?? body, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `fynvita-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice({ kind: "ok", text: "Your data export has downloaded." });
    } catch {
      setNotice({
        kind: "error",
        text: "We couldn't prepare your export. Please try again in a few minutes.",
      });
    } finally {
      setExporting(false);
    }
  };

  const deleteAccount = async () => {
    setDeleting(true);
    setNotice(null);
    const res = await fetch("/api/privacy/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: "DELETE" }),
    }).catch(() => null);
    const body = res
      ? ((await res.json().catch(() => null)) as { status?: unknown } | null)
      : null;
    const outcome = erasureOutcome(res?.status ?? null, body?.status);
    if (outcome === "deleted") {
      // The account is gone; drop this browser's session too so it stops
      // trying to refresh tokens for a deleted user.
      await signOutHere();
      window.location.href = "/?account=deleted";
      return;
    }
    setDeleting(false);
    if (outcome === "unconfirmed") {
      // A retry from here could meet the 401 of an account it already
      // deleted and call that a refusal: sign out, and let signing in tell.
      await signOutHere();
      setDeletionUnconfirmed(true);
      return;
    }
    // Once the data is gone, a refused attempt to finish does not bring it back.
    const isDataGone = outcome === "partial" || dataDeleted;
    setDataDeleted(isDataGone);
    setNotice({
      kind: "error",
      text:
        isDataGone
          ? "Your data was deleted, but your sign-in couldn't be closed. Select Permanently delete again to finish, or contact support."
          : "Your account was not deleted, and nothing was removed. Please try again, or contact support if this keeps happening.",
    });
  };

  if (deletionUnconfirmed) {
    return (
      <div role="alert" className="rounded-lg border border-red-200 dark:border-red-800 p-4">
        <p className="text-gray-900 dark:text-white mb-3">
          We couldn&apos;t confirm whether your account was deleted, so you&apos;ve been
          signed out. Sign in again to check: if you still can, your account wasn&apos;t
          deleted, and you can delete it from Privacy settings.
        </p>
        <a href="/auth/login" className="font-medium text-emerald-700 dark:text-emerald-400 underline">
          Sign in
        </a>
      </div>
    );
  }

  return (
    <div>
      <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
        Privacy Settings
      </h2>
      <p className="text-gray-600 dark:text-slate-300 mb-8">
        Control how your data is used. Changes save as soon as you make them.
      </p>

      <div aria-live="polite" className="min-h-[1.5rem] mb-4">
        {notice && (
          <p
            className={`text-sm ${notice.kind === "ok" ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}
          >
            {notice.text}
          </p>
        )}
      </div>

      <div className="space-y-6">
        <section
          aria-labelledby="consent-heading"
          className="pb-6 border-b border-gray-200 dark:border-slate-700"
        >
          <h3
            id="consent-heading"
            className="font-semibold text-gray-900 dark:text-white mb-4"
          >
            How we use your data
          </h3>

          {loadState === "loading" && (
            <p role="status" className="text-sm text-gray-500 dark:text-slate-400">
              Loading your preferences…
            </p>
          )}

          {loadState === "error" && (
            <div className="rounded-lg bg-red-50 dark:bg-red-900/20 p-4 text-sm text-red-700 dark:text-red-300">
              We couldn&apos;t load your privacy preferences.{" "}
              <button
                type="button"
                onClick={() => void loadConsents()}
                className="underline font-medium"
              >
                Try again
              </button>
            </div>
          )}

          {loadState === "ready" && (
            <ul className="space-y-4">
              {CONSENT_OPTIONS.map((opt) => {
                const on = consents[opt.type];
                const labelId = `consent-${opt.type}-label`;
                const descId = `consent-${opt.type}-desc`;
                return (
                  <li key={opt.type} className="flex items-center justify-between gap-4">
                    <div>
                      <p id={labelId} className="font-medium text-gray-900 dark:text-white">
                        {opt.title}
                      </p>
                      <p id={descId} className="text-sm text-gray-500 dark:text-slate-400">
                        {opt.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={on}
                      aria-labelledby={labelId}
                      aria-describedby={descId}
                      disabled={pending.has(opt.type)}
                      onClick={() => void toggleConsent(opt.type)}
                      className={`relative shrink-0 w-12 h-7 rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:opacity-60 ${on ? "bg-emerald-600" : "bg-gray-300 dark:bg-slate-600"}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`block w-6 h-6 bg-white rounded-full shadow transform transition ${on ? "translate-x-5" : "translate-x-0.5"}`}
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="your-data-heading">
          <h3
            id="your-data-heading"
            className="font-semibold text-gray-900 dark:text-white mb-2"
          >
            Your data
          </h3>
          <p className="text-sm text-gray-500 dark:text-slate-400 mb-4">
            Download a copy of everything we hold about you, or permanently
            delete your account.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void downloadData()}
              disabled={exporting}
              className="min-h-[44px] px-4 py-2 bg-gray-100 dark:bg-slate-700 text-gray-800 dark:text-slate-100 rounded-lg hover:bg-gray-200 dark:hover:bg-slate-600 disabled:opacity-60 transition"
            >
              {exporting ? "Preparing export…" : "Download my data"}
            </button>
            <button
              type="button"
              onClick={() => setShowDelete((v) => !v)}
              aria-expanded={showDelete}
              aria-controls="delete-account-panel"
              className="min-h-[44px] px-4 py-2 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/40 transition"
            >
              Delete my account
            </button>
          </div>

          {showDelete && (
            <div
              id="delete-account-panel"
              className="mt-4 rounded-lg border border-red-200 dark:border-red-800 p-4"
            >
              <p className="text-sm text-gray-800 dark:text-slate-200 mb-3">
                This permanently deletes your account, linked accounts, disputes
                and documents. It cannot be undone. Download your data first if
                you want a copy.
              </p>
              <label
                htmlFor="delete-confirm"
                className="block text-sm font-medium text-gray-900 dark:text-white mb-1"
              >
                Type DELETE to confirm
              </label>
              <div className="flex flex-wrap gap-3">
                <input
                  id="delete-confirm"
                  value={deleteConfirm}
                  onChange={(e) => setDeleteConfirm(e.target.value)}
                  autoComplete="off"
                  className="min-h-[44px] w-48 px-3 py-2 border border-gray-300 dark:border-slate-600 dark:bg-slate-800 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => void deleteAccount()}
                  disabled={deleteConfirm !== "DELETE" || deleting}
                  className="min-h-[44px] px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 transition"
                >
                  {deleting ? "Deleting…" : "Permanently delete"}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
