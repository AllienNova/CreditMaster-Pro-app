"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { BackupCodeRecovery } from "./BackupCodeRecovery";

/**
 * Second sign-in step for users with a verified TOTP factor.
 *
 * Without it, a user who enabled 2FA in /settings/security signed in at aal1,
 * was sent to /dashboard, and then every protected API call answered
 * 403 mfa_required — the app looked broken with no way forward.
 */
export interface MfaChallengeStepProps {
  onVerified: () => void;
  onCancel: () => void;
}

export function MfaChallengeStep({ onVerified, onCancel }: MfaChallengeStepProps) {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [mode, setMode] = useState<"totp" | "backup" | "recovered">("totp");

  useEffect(() => {
    let active = true;
    (async () => {
      const supabase = createClient();
      const { data, error: listError } = await supabase.auth.mfa.listFactors();
      if (!active) return;
      const totp = data?.totp?.find((f) => f.status === "verified");
      if (listError || !totp) {
        setError("We couldn't find your authenticator. Use a backup code instead.");
        return;
      }
      setFactorId(totp.id);
    })();
    return () => {
      active = false;
    };
  }, []);

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factorId || code.length !== 6) return;
    setVerifying(true);
    setError(null);
    const supabase = createClient();
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code,
    });
    setVerifying(false);
    if (verifyError) {
      setError("That code didn't work. Check your authenticator app and try again.");
      setCode("");
      return;
    }
    onVerified();
  };

  const redeemBackupCode = async (backupCode: string) => {
    try {
      const res = await fetch("/api/auth/backup-codes/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: backupCode }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        return { success: false, error: body.message ?? "That backup code is not valid." };
      }
      return { success: true };
    } catch {
      return { success: false, error: "Could not reach the server. Please try again." };
    }
  };

  if (mode === "backup") {
    return (
      <BackupCodeRecovery
        onVerify={redeemBackupCode}
        onBack={() => setMode("totp")}
        onSuccess={() => setMode("recovered")}
      />
    );
  }

  if (mode === "recovered") {
    return (
      <div role="status" className="space-y-4 text-center">
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
          Backup code accepted
        </h2>
        <p className="text-sm text-gray-600 dark:text-slate-300">
          Your old authenticator has been removed and you&apos;ve been signed
          out. Sign in again with your password, then set up a new
          authenticator in Settings → Security.
        </p>
        <button
          type="button"
          onClick={onCancel}
          className="w-full min-h-[44px] rounded-lg bg-emerald-600 text-white font-medium hover:bg-emerald-700"
        >
          Back to sign in
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={verify} className="space-y-4" noValidate>
      <div>
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
          Two-step verification
        </h2>
        <p className="text-sm text-gray-600 dark:text-slate-300 mt-1">
          Enter the 6-digit code from your authenticator app.
        </p>
      </div>
      <div>
        <label
          htmlFor="mfa-code"
          className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-1"
        >
          Verification code
        </label>
        <input
          id="mfa-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={6}
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "mfa-error" : undefined}
          className="w-full min-h-[44px] px-4 py-2 text-center tracking-[0.5em] text-lg border border-gray-300 dark:border-slate-600 dark:bg-slate-900 dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
      </div>
      {error && (
        <p id="mfa-error" role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={!factorId || code.length !== 6 || verifying}
        className="w-full min-h-[44px] rounded-lg bg-emerald-600 text-white font-medium hover:bg-emerald-700 disabled:opacity-50"
      >
        {verifying ? "Verifying…" : "Verify"}
      </button>
      <div className="flex justify-between text-sm">
        <button
          type="button"
          onClick={() => setMode("backup")}
          className="text-emerald-700 dark:text-emerald-400 hover:underline"
        >
          Use a backup code
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="text-gray-600 dark:text-slate-300 hover:underline"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export default MfaChallengeStep;
