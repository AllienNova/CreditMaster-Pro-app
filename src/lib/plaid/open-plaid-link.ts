/**
 * Open real Plaid Link and exchange the resulting public token.
 *
 * Replaces two simulations: PlaidLinkButton alerted "In production, this
 * would open Plaid Link" and exchanged a Math.random() "public token";
 * onboarding marked a fake "Connected Bank ••••1234" as linked.
 *
 * Uses Plaid's hosted script (cdn.plaid.com is already allowed by the CSP in
 * src/middleware.ts) rather than adding a dependency.
 */

const PLAID_SCRIPT = "https://cdn.plaid.com/link/v2/stable/link-initialize.js";

interface PlaidMetadata {
  institution?: { name?: string | null } | null;
  accounts?: Array<{ mask?: string | null; name?: string | null }>;
}

interface PlaidHandler {
  open: () => void;
  destroy?: () => void;
}

interface PlaidGlobal {
  create: (config: {
    token: string;
    onSuccess: (publicToken: string, metadata: PlaidMetadata) => void;
    onExit: (
      error: {
        display_message?: string | null;
        error_message?: string | null;
      } | null,
    ) => void;
  }) => PlaidHandler;
}

declare global {
  interface Window {
    Plaid?: PlaidGlobal;
  }
}

export interface PlaidLinkResult {
  institutionName: string;
  mask: string | null;
  accountCount: number;
}

/** Thrown when the user closes Link without connecting; not an error state. */
export class PlaidLinkCancelled extends Error {
  constructor() {
    super("Bank connection was cancelled.");
    this.name = "PlaidLinkCancelled";
  }
}

let scriptPromise: Promise<PlaidGlobal> | null = null;

function loadPlaid(): Promise<PlaidGlobal> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Plaid Link can only open in the browser."));
  }
  if (window.Plaid) return Promise.resolve(window.Plaid);
  if (!scriptPromise) {
    scriptPromise = new Promise<PlaidGlobal>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = PLAID_SCRIPT;
      script.async = true;
      script.onload = () => {
        if (window.Plaid) {
          resolve(window.Plaid);
        } else {
          // Don't cache a failure: the next attempt should try again.
          scriptPromise = null;
          reject(new Error("Plaid Link failed to load."));
        }
      };
      script.onerror = () => {
        scriptPromise = null;
        reject(new Error("Couldn't reach Plaid. Check your connection and try again."));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

export async function connectBankWithPlaid(): Promise<PlaidLinkResult> {
  const tokenRes = await fetch("/api/financial/plaid/link-token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!tokenRes.ok) {
    throw new Error("Bank connections are unavailable right now. Please try again later.");
  }
  const tokenBody = (await tokenRes.json()) as {
    data?: { linkToken?: string };
    linkToken?: string;
  };
  const linkToken = tokenBody.data?.linkToken ?? tokenBody.linkToken;
  if (!linkToken) {
    throw new Error("Bank connections are unavailable right now. Please try again later.");
  }

  const plaid = await loadPlaid();

  const { publicToken, metadata } = await new Promise<{
    publicToken: string;
    metadata: PlaidMetadata;
  }>((resolve, reject) => {
    const handler = plaid.create({
      token: linkToken,
      onSuccess: (token, meta) => {
        handler.destroy?.();
        resolve({ publicToken: token, metadata: meta });
      },
      onExit: (err) => {
        handler.destroy?.();
        // Only a null error is the user closing Link. Many real failures
        // carry no display_message and must not be reported as a cancel.
        if (err === null) {
          reject(new PlaidLinkCancelled());
        } else {
          reject(
            new Error(
              err.display_message ||
                err.error_message ||
                "We couldn't connect to your bank. Please try again.",
            ),
          );
        }
      },
    });
    handler.open();
  });

  const exchangeRes = await fetch("/api/financial/plaid/exchange-token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ publicToken }),
  });
  if (!exchangeRes.ok) {
    throw new Error("Your bank connected, but we couldn't finish linking it. Please try again.");
  }

  const first = metadata.accounts?.[0];
  return {
    institutionName: metadata.institution?.name || "Your bank",
    mask: first?.mask ?? null,
    accountCount: metadata.accounts?.length ?? 0,
  };
}
