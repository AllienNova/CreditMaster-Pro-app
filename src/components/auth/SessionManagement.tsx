"use client";

import { useState } from "react";

import { createClient } from "@/lib/supabase/client";

/**
 * Sign out everywhere else.
 *
 * This used to list sessions from `public.sessions` with a Revoke button that
 * promised "the device will be logged out". Nothing in the app writes that
 * table, so the list was always empty, and deleting a row there would not end a
 * sign-in. Supabase Auth owns sign-ins, and it can end every one except the
 * current one, so that is what this offers. It cannot list devices, and the
 * screen says so.
 */
export default function SessionManagement() {
  const [state, setState] = useState<"idle" | "working" | "done" | "failed">(
    "idle",
  );

  const signOutOthers = async () => {
    setState("working");
    try {
      const { error } = await createClient().auth.signOut({ scope: "others" });
      setState(error ? "failed" : "done");
    } catch {
      setState("failed");
    }
  };

  return (
    <div className="rounded-lg bg-white p-6 shadow dark:bg-slate-800">
      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
        Signed-in devices
      </h3>
      <p className="mt-1 text-sm text-gray-600 dark:text-slate-300">
        Fynvita cannot list your devices yet. You can sign out everywhere except
        this browser. Do this if you lost a device or used a shared one.
      </p>

      <button
        type="button"
        onClick={signOutOthers}
        disabled={state === "working"}
        className="mt-4 min-h-[44px] rounded-lg border border-gray-300 px-4 py-2 font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-60 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"
      >
        {state === "working" ? "Signing out…" : "Sign out other devices"}
      </button>

      {state === "done" && (
        <p
          role="status"
          className="mt-3 text-sm text-gray-900 dark:text-white"
        >
          Other devices are signed out. One that is open now can keep working
          for a short time, until its current access expires.
        </p>
      )}
      {state === "failed" && (
        <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
          Other devices were not signed out. Please try again.
        </p>
      )}
    </div>
  );
}
