"use client";

import Link from "next/link";
import { LogOut, Settings } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

/**
 * Account block at the foot of the app sidebar.
 *
 * Before it, sign-out existed only inside the dashboard page's own header, a
 * few credit-repair pages and the chat header — most screens had no way to
 * sign out, see who was signed in, or switch theme.
 */
export function SidebarAccount({ onNavigate }: { onNavigate?: () => void }) {
  const { user, signOut } = useAuth();
  const email = user?.email ?? "";
  const name =
    (user?.user_metadata?.full_name as string | undefined) ||
    (user?.user_metadata?.name as string | undefined) ||
    email.split("@")[0] ||
    "Your account";
  const initial = (name[0] ?? "?").toUpperCase();

  return (
    <div className="mt-6 border-t border-gray-200 px-3 pt-4 dark:border-slate-700">
      <div className="flex items-center gap-3 px-1">
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-sm font-semibold text-white"
        >
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
            {name}
          </p>
          {email && (
            <p className="truncate text-xs text-gray-500 dark:text-slate-400">{email}</p>
          )}
        </div>
        <ThemeToggle variant="icon" />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link
          href="/settings"
          onClick={onNavigate}
          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-sm text-gray-700 hover:bg-gray-100 dark:text-slate-200 dark:hover:bg-slate-700/60"
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
          Settings
        </Link>
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-sm text-gray-700 hover:bg-gray-100 dark:text-slate-200 dark:hover:bg-slate-700/60"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign out
        </button>
      </div>
    </div>
  );
}

export default SidebarAccount;
