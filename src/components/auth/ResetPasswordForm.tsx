"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { authService } from "@/lib/auth/auth-service";
import { createClient } from "@/lib/supabase/client";
import { BrandMark } from "@/components/brand";
import { PasswordToggle } from "./PasswordToggle";

export default function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // The emailed link comes back here with a one-time ?code= (and nothing else),
  // which the Supabase client swaps for a session. Only ?mode=reset used to open
  // the new-password form, and no link ever carried it, so people who followed
  // the email were asked for their address again.
  const [isResetMode, setIsResetMode] = useState(
    () => searchParams.get("mode") === "reset" || searchParams.has("code"),
  );

  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    const { data } = createClient().auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setIsResetMode(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Supabase sends an expired or used link back with ?error= in the URL.
  const linkFailed = searchParams.has("error");

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    if (!email) {
      setError("Please enter your email address");
      setLoading(false);
      return;
    }

    const response = await authService.requestPasswordReset({ email });

    if (response.success) {
      setSuccess(true);
    } else {
      setError(response.error || "Failed to send reset email");
    }

    setLoading(false);
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    if (!newPassword || !confirmPassword) {
      setError("Please fill in all fields");
      setLoading(false);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match");
      setLoading(false);
      return;
    }

    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters");
      setLoading(false);
      return;
    }

    const token = searchParams.get("token") || "";
    const response = await authService.updatePassword({ token, newPassword });

    if (response.success) {
      setSuccess(true);
      setTimeout(() => {
        router.push("/auth/login");
      }, 2000);
    } else {
      setError(response.error || "Failed to update password");
    }

    setLoading(false);
  };

  if (success) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-lg shadow-xl p-8 w-full max-w-md">
        <div role="status" className="text-center">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">
            {isResetMode ? "Password updated" : "Check your email"}
          </h1>
          <p className="text-gray-600 dark:text-slate-300 mb-6">
            {isResetMode
              ? "Taking you to the sign in page."
              : "If that address has a Fynvita account, we have emailed a link to reset the password."}
          </p>
          {!isResetMode && (
            <Link
              href="/auth/login"
              className="inline-block px-6 py-3 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-all font-semibold"
            >
              Back to sign in
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg shadow-xl p-8 w-full max-w-md">
      {/* Logo */}
      <div className="text-center mb-8">
        <div className="flex items-center justify-center mb-3">
          <BrandMark variant="vertical" height={80} priority />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          {isResetMode ? "Set New Password" : "Reset Password"}
        </h1>
        <p className="text-gray-600 dark:text-slate-300 mt-2">
          {isResetMode
            ? "Enter your new password below"
            : "Enter your email to receive reset instructions"}
        </p>
      </div>

      {linkFailed && !error && (
        <p role="alert" className="mb-6 text-sm text-gray-900 dark:text-white">
          That link has expired or was already used. Enter your email to get a
          new one.
        </p>
      )}

      {/* Error Message */}
      {error && (
        <div
          role="alert"
          className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg"
        >
          <div className="flex items-center gap-2">
            <p className="text-red-800 text-sm">{error}</p>
          </div>
        </div>
      )}

      {/* Form */}
      {isResetMode ? (
        <form onSubmit={handleUpdatePassword} className="space-y-6">
          {/* New Password */}
          <div>
            <label
              htmlFor="newPassword"
              className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
            >
              New Password
            </label>
            <div className="relative">
              <input
                id="newPassword"
                type={showPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                placeholder="••••••••"
                className="w-full px-4 py-3 border border-gray-300 dark:border-slate-600 rounded-lg bg-white text-gray-900 dark:bg-slate-700 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition-colors"
              />
              <PasswordToggle
                shown={showPassword}
                onToggle={() => setShowPassword(!showPassword)}
              />
            </div>
            <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
              Must be at least 8 characters
            </p>
          </div>

          {/* Confirm Password */}
          <div>
            <label
              htmlFor="confirmPassword"
              className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
            >
              Confirm Password
            </label>
            <input
              id="confirmPassword"
              type={showPassword ? "text" : "password"}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              placeholder="••••••••"
              className="w-full px-4 py-3 border border-gray-300 dark:border-slate-600 rounded-lg bg-white text-gray-900 dark:bg-slate-700 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition-colors"
            />
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full px-6 py-3 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-all font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "Updating..." : "Update Password"}
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setIsResetMode(false);
            }}
            className="min-h-[44px] w-full text-sm text-emerald-700 underline dark:text-emerald-300"
          >
            Send me a new link
          </button>
        </form>
      ) : (
        <form onSubmit={handleRequestReset} className="space-y-6">
          {/* Email */}
          <div>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
            >
              Email Address
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="you@example.com"
              className="w-full px-4 py-3 border border-gray-300 dark:border-slate-600 rounded-lg bg-white text-gray-900 dark:bg-slate-700 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition-colors"
            />
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full px-6 py-3 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-all font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "Sending..." : "Send Reset Link"}
          </button>
        </form>
      )}

      {/* Back to sign in */}
      <div className="mt-6 text-center">
        <Link
          href="/auth/login"
          className="text-blue-600 hover:text-blue-700 font-semibold text-sm"
        >
          ← Back to sign in
        </Link>
      </div>
    </div>
  );
}
