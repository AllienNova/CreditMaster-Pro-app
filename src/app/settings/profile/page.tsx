"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Profile settings, backed by GET/PATCH /api/profile.
 *
 * This page used to pre-fill "John Doe / john.doe@example.com" for every user
 * and "save" with setTimeout + alert(). It now loads the signed-in user's real
 * profile and writes only the fields the API accepts (full_name, phone,
 * address). Email is shown read-only: changing it is an auth operation, not a
 * profile edit.
 */

interface ProfileForm {
  fullName: string;
  phone: string;
  address: string;
}

const EMPTY: ProfileForm = { fullName: "", phone: "", address: "" };

export default function ProfileSettingsPage() {
  const [form, setForm] = useState<ProfileForm>(EMPTY);
  const [saved, setSaved] = useState<ProfileForm>(EMPTY);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const res = await fetch("/api/profile");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as {
        profile?: { email?: string; full_name?: string | null; phone?: string | null; address?: string | null };
      };
      const p = body.profile ?? {};
      const next = {
        fullName: p.full_name ?? "",
        phone: p.phone ?? "",
        address: typeof p.address === "string" ? p.address : "",
      };
      setForm(next);
      setSaved(next);
      setEmail(p.email ?? "");
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty =
    form.fullName !== saved.fullName ||
    form.phone !== saved.phone ||
    form.address !== saved.address;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: form.fullName.trim(),
          phone: form.phone.trim(),
          address: form.address.trim(),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSaved(form);
      setNotice({ kind: "ok", text: "Profile saved." });
    } catch {
      setNotice({ kind: "error", text: "We couldn't save your profile. Please try again." });
    } finally {
      setSaving(false);
    }
  };

  const initials =
    form.fullName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("") || "?";

  const inputClass =
    "w-full min-h-[44px] px-4 py-2 border border-gray-300 dark:border-slate-600 dark:bg-slate-800 dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500";

  return (
    <div>
      <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
        Profile Settings
      </h2>
      <p className="text-gray-600 dark:text-slate-300 mb-8">
        Update your personal information
      </p>

      {status === "loading" && (
        <p role="status" className="text-sm text-gray-500 dark:text-slate-400">
          Loading your profile…
        </p>
      )}

      {status === "error" && (
        <div role="alert" className="rounded-lg bg-red-50 dark:bg-red-900/20 p-4 text-sm text-red-700 dark:text-red-300">
          We couldn&apos;t load your profile.{" "}
          <button type="button" onClick={() => void load()} className="underline font-medium">
            Try again
          </button>
        </div>
      )}

      {status === "ready" && (
        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          <div className="flex items-center gap-6 pb-6 border-b border-gray-200 dark:border-slate-700">
            <div
              aria-hidden="true"
              className="w-20 h-20 rounded-full bg-emerald-600 flex items-center justify-center text-white text-2xl font-bold"
            >
              {initials}
            </div>
            <div>
              <p className="font-medium text-gray-900 dark:text-white">
                {form.fullName || "Add your name"}
              </p>
              <p className="text-sm text-gray-500 dark:text-slate-400">{email}</p>
            </div>
          </div>

          <div>
            <label htmlFor="profile-full-name" className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-1">
              Full name
            </label>
            <input
              id="profile-full-name"
              autoComplete="name"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="profile-email" className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-1">
              Email
            </label>
            <input
              id="profile-email"
              type="email"
              value={email}
              readOnly
              aria-describedby="profile-email-help"
              className={`${inputClass} bg-gray-50 dark:bg-slate-900 text-gray-600 dark:text-slate-400`}
            />
            <p id="profile-email-help" className="text-xs text-gray-500 dark:text-slate-400 mt-1">
              Your sign-in email. Contact support to change it.
            </p>
          </div>

          <div>
            <label htmlFor="profile-phone" className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-1">
              Phone
            </label>
            <input
              id="profile-phone"
              type="tel"
              autoComplete="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="profile-address" className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-1">
              Mailing address
            </label>
            <textarea
              id="profile-address"
              autoComplete="street-address"
              rows={3}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              aria-describedby="profile-address-help"
              className={inputClass}
            />
            <p id="profile-address-help" className="text-xs text-gray-500 dark:text-slate-400 mt-1">
              Used as the return address on your goodwill and dispute letters, which are signed with the name above.
            </p>
          </div>

          <div className="flex items-center justify-end gap-4 pt-6 border-t border-gray-200 dark:border-slate-700">
            <p aria-live="polite" className="text-sm">
              {notice && (
                <span className={notice.kind === "ok" ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}>
                  {notice.text}
                </span>
              )}
            </p>
            <button
              type="submit"
              disabled={!dirty || saving}
              className="min-h-[44px] px-6 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition"
            >
              {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
