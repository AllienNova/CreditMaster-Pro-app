"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/useAuth";

/**
 * Calls go through /api/auth/backup-codes, not the old browser-side service.
 *
 * That service could not work and never had: `backup_codes` has RLS enabled
 * with zero policies, and the redemption RPC is granted to `service_role`
 * alone — so every read and write from the browser failed closed while this
 * screen reported success. The codes are also generated server-side now, which
 * is the point: client-generated entropy for a credential is not a credential.
 *
 * The guard reads the Authorization header only (jwt-validation.ts:68), so the
 * bearer token is explicit rather than relying on the session cookie. Same
 * pattern as settings/billing/page.tsx:94.
 */
async function authedFetch(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) throw new Error("Your session has expired. Sign in again.");

  return fetch(path, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${session.access_token}`,
    },
  });
}

export default function BackupCodesManagement() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  // null until the count is read, so a failed read is never shown as "none".
  const [remainingCount, setRemainingCount] = useState<number | null>(null);
  const [showCodes, setShowCodes] = useState(false);

  const loadRemainingCount = useCallback(async () => {
    if (!user) return;

    try {
      // No user id in the path or body: the route derives it from the token.
      // Passing one would be an IDOR invitation on a credential surface.
      const res = await authedFetch("/api/auth/backup-codes");
      if (!res.ok) return;
      const { remaining } = await res.json();
      if (typeof remaining === "number") setRemainingCount(remaining);
    } catch {
      // A failed count is not worth an error banner — the generate button
      // still works, and the count reappears on the next load.
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      void loadRemainingCount();
    }
  }, [user, loadRemainingCount]);

  const handleGenerateCodes = async () => {
    if (!user) return;

    // An unknown count may hide existing codes, so it asks as well.
    if (remainingCount !== 0) {
      if (
        !confirm(
          "Any backup codes you already have will stop working. Continue?",
        )
      ) {
        return;
      }
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await authedFetch("/api/auth/backup-codes", {
        method: "POST",
      });

      if (res.status === 403) {
        // The AAL2 gate: this user holds a verified factor but has not
        // completed it this session. Minting fresh codes at aal1 would turn
        // password-only access into a permanent MFA bypass, so it is refused.
        throw new Error(
          "Complete two-factor authentication before generating new backup codes.",
        );
      }

      if (!res.ok) {
        throw new Error("Failed to generate backup codes");
      }

      const { codes } = await res.json();
      if (!Array.isArray(codes) || codes.length === 0) {
        throw new Error("Failed to generate backup codes");
      }

      setBackupCodes(codes);
      setShowCodes(true);
      setSuccess(
        "Backup codes generated. Save them now. They cannot be shown again.",
      );
      await loadRemainingCount();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to generate backup codes",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadCodes = () => {
    const text = backupCodes.join("\n");
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fynvita-backup-codes.txt";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyToClipboard = async () => {
    setError(null);
    try {
      await navigator.clipboard.writeText(backupCodes.join("\n"));
      setSuccess("Backup codes copied.");
    } catch {
      setSuccess(null);
      setError("The codes were not copied. Download or print them instead.");
    }
  };

  const handlePrint = () => {
    const printWindow = window.open("", "", "width=600,height=400");
    if (!printWindow) return;

    const doc = printWindow.document;

    // Build the document with DOM APIs so backup-code strings never flow
    // through innerHTML or raw HTML interpolation (defence-in-depth against
    // stored XSS if code generation ever accepts user-influenced values).
    doc.title = "Fynvita - Backup Codes";

    const style = doc.createElement("style");
    style.textContent = `
      body { font-family: Arial, sans-serif; padding: 20px; }
      h1 { color: #667eea; }
      .codes { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin: 20px 0; }
      .code { background: #f3f4f6; padding: 10px; border-radius: 5px; font-family: monospace; font-size: 14px; }
      .warning { background: #fef3c7; border-left: 4px solid #f59e0b; padding: 15px; margin: 20px 0; }
    `;
    doc.head.appendChild(style);

    const heading = doc.createElement("h1");
    heading.textContent = "Fynvita - Backup Codes";
    doc.body.appendChild(heading);

    const generated = doc.createElement("p");
    generated.textContent = `Generated: ${new Date().toLocaleString()}`;
    doc.body.appendChild(generated);

    const warning = doc.createElement("div");
    warning.className = "warning";
    const warningStrong = doc.createElement("strong");
    warningStrong.textContent = "Important:";
    warning.appendChild(warningStrong);
    warning.appendChild(
      doc.createTextNode(
        " Store these codes in a secure place. Each code can only be used once.",
      ),
    );
    doc.body.appendChild(warning);

    const grid = doc.createElement("div");
    grid.className = "codes";
    for (const code of backupCodes) {
      const cell = doc.createElement("div");
      cell.className = "code";
      cell.textContent = code;
      grid.appendChild(cell);
    }
    doc.body.appendChild(grid);

    doc.close();
    printWindow.print();
  };

  if (!user) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-6">
        <p className="text-gray-600 dark:text-slate-300">
          Please log in to manage backup codes.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
            Backup Codes
          </h3>
          <p className="text-sm text-gray-600 dark:text-slate-300 mt-1">
            Use backup codes to access your account if you lose your 2FA device
          </p>
        </div>
        {remainingCount !== null && remainingCount > 0 && (
          <div className="px-3 py-1 rounded-full text-sm font-medium bg-green-100 text-green-800">
            {remainingCount} codes remaining
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="mb-4 p-4 rounded-lg bg-red-50 text-red-800 border border-red-200">
          <p className="text-sm">{error}</p>
        </div>
      )}

      {success && (
        <div role="status" className="mb-4 p-4 rounded-lg bg-green-50 text-green-800 border border-green-200">
          <p className="text-sm">{success}</p>
        </div>
      )}

      {!showCodes ? (
        <div className="space-y-4">
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <h4 className="font-medium text-blue-900 mb-2">
              What are backup codes?
            </h4>
            <ul className="text-sm text-blue-800 space-y-1">
              <li>• One-time use codes for 2FA recovery</li>
              <li>• Use them if you lose access to your authenticator app</li>
              <li>• Each code can only be used once</li>
              <li>
                • Store them in a secure place (password manager, safe, etc.)
              </li>
            </ul>
          </div>

          {remainingCount === null ? (
            <p className="text-sm text-gray-600 dark:text-slate-300">
              We could not check how many backup codes you have left.
            </p>
          ) : remainingCount === 0 ? (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <p className="text-sm text-yellow-800">
                You don't have any backup codes. Generate them now to ensure you
                can recover your account.
              </p>
            </div>
          ) : (
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <p className="text-sm text-green-800">
                You have {remainingCount} unused backup codes.
              </p>
            </div>
          )}

          <button
            onClick={handleGenerateCodes}
            disabled={loading}
            className="w-full bg-gradient-to-r from-blue-600 to-blue-600 text-white py-3 px-6 rounded-lg font-semibold hover:from-blue-700 hover:to-blue-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading
              ? "Generating..."
              : remainingCount
                ? "Regenerate Backup Codes"
                : "Generate Backup Codes"}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
            <p className="text-sm text-yellow-800 font-medium">
              Save these codes now! You won't be able to see them again.
            </p>
          </div>

          <div className="bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg p-6">
            <div className="grid grid-cols-2 gap-3">
              {backupCodes.map((code, index) => (
                <div
                  key={index}
                  className="bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-600 rounded p-3 font-mono text-center text-lg font-semibold"
                >
                  {code}
                </div>
              ))}
            </div>
          </div>

          <div className="flex gap-3">
            <button
              onClick={handleDownloadCodes}
              className="flex-1 px-4 py-3 bg-emerald-600 text-white rounded-lg font-medium hover:bg-emerald-700 transition-all"
            >
              Download
            </button>
            <button
              onClick={handleCopyToClipboard}
              className="flex-1 px-4 py-3 bg-green-600 text-white rounded-lg font-medium hover:bg-green-700 transition-all"
            >
              Copy
            </button>
            <button
              onClick={handlePrint}
              className="flex-1 px-4 py-3 bg-emerald-600 text-white rounded-lg font-medium hover:bg-emerald-700 transition-all"
            >
              Print
            </button>
          </div>

          <button
            onClick={() => {
              setShowCodes(false);
              setBackupCodes([]);
            }}
            className="w-full px-4 py-3 border border-gray-300 dark:border-slate-600 rounded-lg text-gray-700 dark:text-slate-200 font-medium hover:bg-gray-50 dark:hover:bg-slate-700 dark:bg-slate-900 transition-all"
          >
            I've Saved My Codes
          </button>

          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <h4 className="font-medium text-red-900 mb-2">
              Important Security Tips
            </h4>
            <ul className="text-sm text-red-800 space-y-1">
              <li>• Store codes in a password manager or secure location</li>
              <li>• Don't share codes with anyone</li>
              <li>• Each code can only be used once</li>
              <li>
                • Generate new codes if you suspect they've been compromised
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
