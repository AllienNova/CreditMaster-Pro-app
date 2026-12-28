"use client";

import { useCallback, useEffect, useState } from "react";
import { PushNotificationToggle } from "@/components/notifications";
import { useAuth } from "@/hooks/useAuth";

/**
 * Notification settings, backed by GET/PUT /api/notifications/preferences.
 *
 * This page used to keep a per-topic × per-channel grid that no API stored,
 * and "saved" it with setTimeout + alert(). It now edits exactly the model the
 * server persists: three delivery channels, per-topic switches and quiet
 * hours.
 */

type Channel = "emailEnabled" | "pushEnabled" | "smsEnabled";
type Topic =
  | "score_change"
  | "dispute_update"
  | "payment_reminder"
  | "document_processed"
  | "recommendation"
  | "system"
  | "promotion";

interface Preferences {
  emailEnabled: boolean;
  pushEnabled: boolean;
  smsEnabled: boolean;
  channels: Record<Topic, boolean>;
  quietHours: { enabled: boolean; start: string; end: string };
}

const CHANNELS: Array<{ key: Channel; label: string; description: string }> = [
  {
    key: "emailEnabled",
    label: "Email",
    description: "Sent to your sign-in email",
  },
  {
    key: "pushEnabled",
    label: "Push",
    description: "On devices where you allowed notifications",
  },
  {
    key: "smsEnabled",
    label: "Text message",
    description: "To the phone number on your profile",
  },
];

const TOPICS: Array<{ key: Topic; label: string; description: string }> = [
  {
    key: "score_change",
    label: "Credit score changes",
    description:
      "Needs a score on file. Fynvita cannot get one from the bureaus yet",
  },
  {
    key: "dispute_update",
    label: "Dispute updates",
    description: "When you or we change a dispute's status",
  },
  {
    key: "payment_reminder",
    label: "Payment reminders",
    description: "Before bills are due",
  },
  {
    key: "document_processed",
    label: "Documents",
    description: "When an upload finishes processing",
  },
  {
    key: "recommendation",
    label: "Recommendations",
    description: "Suggestions from your coach",
  },
  {
    key: "system",
    label: "Account & security",
    description: "Sign-ins, security and billing notices",
  },
  {
    key: "promotion",
    label: "Product news & offers",
    description: "New features and partner offers",
  },
];

function Switch({
  id,
  checked,
  onChange,
  labelledBy,
  describedBy,
  disabled,
}: {
  id: string;
  checked: boolean;
  onChange: () => void;
  labelledBy: string;
  describedBy?: string;
  disabled?: boolean;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={onChange}
      className={`relative shrink-0 w-12 h-7 rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:opacity-50 ${checked ? "bg-emerald-600" : "bg-gray-300 dark:bg-slate-600"}`}
    >
      <span
        aria-hidden="true"
        className={`block w-6 h-6 bg-white rounded-full shadow transform transition ${checked ? "translate-x-5" : "translate-x-0.5"}`}
      />
    </button>
  );
}

export default function NotificationsSettingsPage() {
  const { user } = useAuth();
  const userId = user?.id ?? "guest";
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [savedJson, setSavedJson] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const res = await fetch("/api/notifications/preferences");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { preferences: Preferences };
      const p: Preferences = {
        emailEnabled: body.preferences.emailEnabled,
        pushEnabled: body.preferences.pushEnabled,
        smsEnabled: body.preferences.smsEnabled,
        channels: body.preferences.channels,
        quietHours: body.preferences.quietHours,
      };
      setPrefs(p);
      setSavedJson(JSON.stringify(p));
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = prefs !== null && JSON.stringify(prefs) !== savedJson;

  const handleSave = async () => {
    if (!prefs) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/notifications/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(prefs),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSavedJson(JSON.stringify(prefs));
      setNotice({ kind: "ok", text: "Notification preferences saved." });
    } catch {
      setNotice({
        kind: "error",
        text: "We couldn't save your preferences. Please try again.",
      });
    } finally {
      setSaving(false);
    }
  };

  const noChannel =
    prefs !== null &&
    !prefs.emailEnabled &&
    !prefs.pushEnabled &&
    !prefs.smsEnabled;

  return (
    <div>
      <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
        Notification Settings
      </h2>
      <p className="text-gray-600 dark:text-slate-300 mb-8">
        Choose how and when we contact you
      </p>

      <div className="mb-8 p-6 bg-blue-50 dark:bg-slate-800 rounded-xl border border-blue-100 dark:border-slate-700">
        <h3 className="font-semibold text-gray-900 dark:text-white mb-2">
          Browser push on this device
        </h3>
        <p className="text-sm text-gray-600 dark:text-slate-300 mb-4">
          Get notifications in this browser when Fynvita is not open.
        </p>
        <PushNotificationToggle
          userId={userId}
          showLabel={true}
          showDescription={true}
          className="bg-white dark:bg-slate-800 p-4 rounded-lg shadow-sm"
        />
      </div>

      {status === "loading" && (
        <p role="status" className="text-sm text-gray-500 dark:text-slate-400">
          Loading your preferences…
        </p>
      )}

      {status === "error" && (
        <div
          role="alert"
          className="rounded-lg bg-red-50 dark:bg-red-900/20 p-4 text-sm text-red-700 dark:text-red-300"
        >
          We couldn&apos;t load your notification preferences.{" "}
          <button
            type="button"
            onClick={() => void load()}
            className="underline font-medium"
          >
            Try again
          </button>
        </div>
      )}

      {status === "ready" && prefs && (
        <>
          <section
            aria-labelledby="channels-heading"
            className="pb-6 border-b border-gray-200 dark:border-slate-700"
          >
            <h3
              id="channels-heading"
              className="font-semibold text-gray-900 dark:text-white mb-4"
            >
              Delivery channels
            </h3>
            <ul className="space-y-4">
              {CHANNELS.map((c) => (
                <li
                  key={c.key}
                  className="flex items-center justify-between gap-4"
                >
                  <div>
                    <p
                      id={`ch-${c.key}-l`}
                      className="font-medium text-gray-900 dark:text-white"
                    >
                      {c.label}
                    </p>
                    <p
                      id={`ch-${c.key}-d`}
                      className="text-sm text-gray-500 dark:text-slate-400"
                    >
                      {c.description}
                    </p>
                  </div>
                  <Switch
                    id={`ch-${c.key}`}
                    checked={prefs[c.key]}
                    labelledBy={`ch-${c.key}-l`}
                    describedBy={`ch-${c.key}-d`}
                    onChange={() =>
                      setPrefs({ ...prefs, [c.key]: !prefs[c.key] })
                    }
                  />
                </li>
              ))}
            </ul>
            {noChannel && (
              <p className="mt-4 text-sm text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 rounded-lg p-3">
                With every channel off you won&apos;t receive any notifications,
                including security alerts.
              </p>
            )}
          </section>

          <section
            aria-labelledby="topics-heading"
            className="py-6 border-b border-gray-200 dark:border-slate-700"
          >
            <h3
              id="topics-heading"
              className="font-semibold text-gray-900 dark:text-white mb-4"
            >
              What to notify me about
            </h3>
            <ul className="space-y-4">
              {TOPICS.map((t) => (
                <li
                  key={t.key}
                  className="flex items-center justify-between gap-4"
                >
                  <div>
                    <p
                      id={`tp-${t.key}-l`}
                      className="font-medium text-gray-900 dark:text-white"
                    >
                      {t.label}
                    </p>
                    <p
                      id={`tp-${t.key}-d`}
                      className="text-sm text-gray-500 dark:text-slate-400"
                    >
                      {t.description}
                    </p>
                  </div>
                  <Switch
                    id={`tp-${t.key}`}
                    checked={Boolean(prefs.channels[t.key])}
                    labelledBy={`tp-${t.key}-l`}
                    describedBy={`tp-${t.key}-d`}
                    onChange={() =>
                      setPrefs({
                        ...prefs,
                        channels: {
                          ...prefs.channels,
                          [t.key]: !prefs.channels[t.key],
                        },
                      })
                    }
                  />
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="quiet-heading" className="py-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h3
                  id="quiet-heading"
                  className="font-semibold text-gray-900 dark:text-white"
                >
                  Quiet hours
                </h3>
                <p
                  id="quiet-desc"
                  className="text-sm text-gray-500 dark:text-slate-400"
                >
                  Pause non-urgent notifications overnight
                </p>
              </div>
              <Switch
                id="quiet-enabled"
                checked={prefs.quietHours.enabled}
                labelledBy="quiet-heading"
                describedBy="quiet-desc"
                onChange={() =>
                  setPrefs({
                    ...prefs,
                    quietHours: {
                      ...prefs.quietHours,
                      enabled: !prefs.quietHours.enabled,
                    },
                  })
                }
              />
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <label htmlFor="quiet-start" className="sr-only">
                Quiet hours start
              </label>
              <input
                id="quiet-start"
                type="time"
                value={prefs.quietHours.start}
                disabled={!prefs.quietHours.enabled}
                onChange={(e) =>
                  setPrefs({
                    ...prefs,
                    quietHours: { ...prefs.quietHours, start: e.target.value },
                  })
                }
                className="min-h-[44px] px-3 py-2 border border-gray-300 dark:border-slate-600 dark:bg-slate-800 rounded-lg disabled:opacity-50"
              />
              <span
                className="text-gray-500 dark:text-slate-400"
                aria-hidden="true"
              >
                to
              </span>
              <label htmlFor="quiet-end" className="sr-only">
                Quiet hours end
              </label>
              <input
                id="quiet-end"
                type="time"
                value={prefs.quietHours.end}
                disabled={!prefs.quietHours.enabled}
                onChange={(e) =>
                  setPrefs({
                    ...prefs,
                    quietHours: { ...prefs.quietHours, end: e.target.value },
                  })
                }
                className="min-h-[44px] px-3 py-2 border border-gray-300 dark:border-slate-600 dark:bg-slate-800 rounded-lg disabled:opacity-50"
              />
            </div>
          </section>

          <div className="flex items-center justify-end gap-4 pt-6 border-t border-gray-200 dark:border-slate-700">
            <p aria-live="polite" className="text-sm">
              {notice && (
                <span
                  className={
                    notice.kind === "ok"
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-red-700 dark:text-red-400"
                  }
                >
                  {notice.text}
                </span>
              )}
            </p>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={!dirty || saving}
              className="min-h-[44px] px-6 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition"
            >
              {saving ? "Saving…" : "Save preferences"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
