"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import BackupCodesManagement from "@/components/auth/BackupCodesManagement";
import PasskeyManagement from "@/components/auth/PasskeyManagement";
import SessionManagement from "@/components/auth/SessionManagement";
import TwoFactorSettings from "@/components/auth/TwoFactorSettings";
import { useAuth } from "@/hooks/useAuth";

const CARD = "rounded-lg bg-white p-6 shadow dark:bg-slate-800";
const CARD_HEADING = "text-lg font-semibold text-gray-900 dark:text-white";

/** The settings layout supplies the h1. */
export default function SecuritySettingsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.push("/auth/login");
    }
  }, [user, loading, router]);

  if (loading) {
    return (
      <p role="status" className="text-gray-600 dark:text-slate-300">
        Loading your security settings
      </p>
    );
  }

  if (!user) {
    return null;
  }

  const userName =
    user.user_metadata?.name || user.user_metadata?.full_name || "";

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
          Security
        </h2>
        <p className="mt-1 text-gray-600 dark:text-slate-300">
          How you sign in to Fynvita.
        </p>
      </div>

      <section className={CARD}>
        <h3 className={CARD_HEADING}>Account</h3>
        <dl className="mt-4 space-y-3">
          <div>
            <dt className="text-sm text-gray-600 dark:text-slate-300">Email</dt>
            <dd className="text-gray-900 dark:text-white">{user.email}</dd>
          </div>
          <div>
            <dt className="text-sm text-gray-600 dark:text-slate-300">Name</dt>
            <dd className="text-gray-900 dark:text-white">
              {userName || "Not set"}
            </dd>
          </div>
        </dl>
      </section>

      <PasskeyManagement
        userId={user.id}
        userName={user.email || ""}
        displayName={userName || user.email || ""}
      />

      <TwoFactorSettings />

      <BackupCodesManagement />

      <SessionManagement />

      <section className={CARD}>
        <h3 className={CARD_HEADING}>Password</h3>
        <p className="mt-1 text-sm text-gray-600 dark:text-slate-300">
          We email you a link to choose a new password.
        </p>
        <Link
          href="/auth/reset-password"
          className="mt-4 inline-flex min-h-[44px] items-center rounded-lg border border-gray-300 px-4 py-2 font-medium text-gray-700 hover:bg-gray-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          Change your password
        </Link>
      </section>
    </div>
  );
}
