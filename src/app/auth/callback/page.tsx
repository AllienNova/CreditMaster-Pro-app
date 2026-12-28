"use client";

import Link from "next/link";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { safeRedirectPath } from "@/lib/navigation/safe-redirect";
import { createClient } from "@/lib/supabase/client";

/**
 * OAuth Callback Page
 *
 * Handles OAuth redirect callbacks using PKCE flow.
 * Respects 'next' query parameter for redirect after auth.
 */
function AuthCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const handleCallback = async () => {
      try {
        // Create browser client for OAuth callback
        const supabase = createClient();

        // Handle PKCE code exchange (modern OAuth flow)
        const code = searchParams.get("code");
        const errorParam = searchParams.get("error");

        // Check for OAuth errors
        if (errorParam) {
          throw new Error(errorParam);
        }

        if (code) {
          // Exchange code for session (PKCE flow)
          const { data, error: exchangeError } =
            await supabase.auth.exchangeCodeForSession(code);

          if (exchangeError) {
            throw exchangeError;
          }

          if (data.user) {
            // The profile already exists: handle_new_user creates it with the
            // auth user, and clients cannot write profiles (20261022000260).

            // Respect 'next' parameter for redirect, default to dashboard
            // Same-origin paths only: ?next= must never send a freshly signed-in
            // user to another site.
            const nextUrl = safeRedirectPath(searchParams.get("next"));
            router.push(nextUrl);
            return;
          }
        }

        // Legacy: Handle hash tokens (fallback for older OAuth configs)
        if (typeof window !== "undefined" && window.location.hash) {
          const hashParams = new URLSearchParams(
            window.location.hash.substring(1),
          );
          const accessToken = hashParams.get("access_token");
          const refreshToken = hashParams.get("refresh_token");

          if (accessToken && refreshToken) {
            // AuthCallback: Using legacy hash token flow (consider PKCE for OAuth config)

            const { error: sessionError } = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });

            if (sessionError) {
              throw sessionError;
            }

            const {
              data: { user },
              error: userError,
            } = await supabase.auth.getUser();

            if (userError) {
              throw userError;
            }

            if (user) {
              // Same-origin paths only: ?next= must never send a freshly signed-in
            // user to another site.
            const nextUrl = safeRedirectPath(searchParams.get("next"));
              router.push(nextUrl);
              return;
            }
          }
        }

        // If we get here without a code or hash, something went wrong
        throw new Error("No authentication code received");
      } catch {
        // The page shows fixed text: `error_description` comes from the URL, so
        // printing it would let any link put words on a Fynvita page.
        setFailed(true);
      }
    };

    handleCallback();
  }, [router, searchParams]);

  if (failed) {
    return (
      <CallbackCard>
        <div role="alert">
          <h1 className={HEADING}>We could not sign you in</h1>
          <p className="mb-6 text-gray-600 dark:text-slate-300">
            The sign-in was cancelled, or the link has expired. Please try
            again.
          </p>
        </div>
        <Link
          href="/auth/login"
          className="inline-flex min-h-[44px] items-center rounded-lg bg-emerald-600 px-6 py-2 font-medium text-white hover:bg-emerald-700"
        >
          Back to sign in
        </Link>
      </CallbackCard>
    );
  }

  return <Working />;
}

const HEADING = "mb-4 text-2xl font-bold text-gray-900 dark:text-white";

function CallbackCard({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 p-4 dark:bg-slate-900">
      <div className="w-full max-w-md rounded-xl bg-white p-8 text-center shadow-xl dark:bg-slate-800">
        {children}
      </div>
    </main>
  );
}

function Working() {
  return (
    <CallbackCard>
      <div
        aria-hidden="true"
        className="mx-auto mb-6 h-16 w-16 animate-spin rounded-full border-b-4 border-emerald-600 motion-reduce:animate-none"
      />
      <h1 className={HEADING}>Signing you in</h1>
      <p role="status" className="text-gray-600 dark:text-slate-300">
        This should only take a moment.
      </p>
    </CallbackCard>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<Working />}>
      <AuthCallbackContent />
    </Suspense>
  );
}
