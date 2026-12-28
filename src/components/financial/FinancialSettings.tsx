"use client";

/**
 * Notification choices for money alerts, stored in notification_preferences.
 * Only switches the server stores are offered.
 */

import { useId, useState } from "react";
import Link from "next/link";
import { ACTION_CLASS, LoadError, LoadingPanel } from "./LoadStates";
import { fetchJson, useLoad } from "./useLoad";

const PREFERENCES_URL = "/api/notifications/preferences";

interface Preferences {
  emailEnabled: boolean;
  pushEnabled: boolean;
  channels: { payment_reminder: boolean; promotion: boolean };
}

type SaveState = "idle" | "saving" | "saved" | "failed";

const loadPreferences = async (): Promise<Preferences> =>
  (await fetchJson<{ preferences: Preferences }>(PREFERENCES_URL)).preferences;

async function savePreferences(preferences: Preferences): Promise<void> {
  // Only the fields on this screen: the route merges them into the stored row.
  const { emailEnabled, pushEnabled, channels } = preferences;
  const response = await fetch(PREFERENCES_URL, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      emailEnabled,
      pushEnabled,
      channels: {
        payment_reminder: channels.payment_reminder,
        promotion: channels.promotion,
      },
    }),
  });
  if (!response.ok) throw new Error(`Save answered ${response.status}`);
}

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3 py-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        aria-describedby={`${id}-description`}
        className="mt-1 h-5 w-5 accent-emerald-600"
      />
      <div>
        <label
          htmlFor={id}
          className="font-medium text-gray-900 dark:text-white"
        >
          {label}
        </label>
        <p
          id={`${id}-description`}
          className="text-sm text-gray-600 dark:text-slate-300"
        >
          {description}
        </p>
      </div>
    </div>
  );
}

function PreferencesForm({ initial }: { initial: Preferences }) {
  const [preferences, setPreferences] = useState(initial);
  const [saveState, setSaveState] = useState<SaveState>("idle");

  const change = (patch: Partial<Preferences>) => {
    setPreferences((current) => ({ ...current, ...patch }));
    setSaveState("idle");
  };

  const handleSave = async () => {
    setSaveState("saving");
    try {
      await savePreferences(preferences);
      setSaveState("saved");
    } catch (error) {
      console.error("Error saving notification preferences:", error);
      setSaveState("failed");
    }
  };

  const { channels } = preferences;

  return (
    <section className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
        Notifications
      </h2>
      <Toggle
        label="Email notifications"
        description="Send notifications to your account email."
        checked={preferences.emailEnabled}
        onChange={(emailEnabled) => change({ emailEnabled })}
      />
      <Toggle
        label="Push notifications"
        description="Send notifications to devices you have allowed."
        checked={preferences.pushEnabled}
        onChange={(pushEnabled) => change({ pushEnabled })}
      />
      <Toggle
        label="Bill reminders"
        description="Tell me before a tracked bill is due."
        checked={channels.payment_reminder}
        onChange={(payment_reminder) =>
          change({ channels: { ...channels, payment_reminder } })
        }
      />
      <Toggle
        label="Offers and news"
        description="Product news and promotions."
        checked={channels.promotion}
        onChange={(promotion) =>
          change({ channels: { ...channels, promotion } })
        }
      />
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saveState === "saving"}
          className={`${ACTION_CLASS} disabled:opacity-50`}
        >
          {saveState === "saving" ? "Saving..." : "Save settings"}
        </button>
        {saveState === "saved" && (
          <p role="status" className="text-gray-700 dark:text-slate-200">
            Settings saved.
          </p>
        )}
        {saveState === "failed" && (
          <p role="alert" className="text-red-700 dark:text-red-400">
            Your settings were not saved. Try again.
          </p>
        )}
      </div>
    </section>
  );
}

const LINK_CLASS = "text-emerald-700 dark:text-emerald-400 underline";

export default function FinancialSettings() {
  const { data, loading, failed, reload } = useLoad(loadPreferences);

  return (
    <div className="space-y-6">
      {loading && <LoadingPanel label="Loading your settings" />}
      {!loading && (failed || !data) && (
        <LoadError
          message="We could not load your settings."
          onRetry={() => void reload()}
        />
      )}
      {!loading && !failed && data && <PreferencesForm initial={data} />}

      <section className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">
          Related settings
        </h2>
        <ul className="space-y-2">
          <li>
            <Link href="/financial/accounts" className={LINK_CLASS}>
              Linked accounts
            </Link>
          </li>
          <li>
            <Link href="/settings/privacy" className={LINK_CLASS}>
              Privacy and data sharing
            </Link>
          </li>
        </ul>
      </section>
    </div>
  );
}
