"use client";

import Link from "next/link";
import { ThemeToggle } from "@/components/ui";
import { useTheme } from "@/contexts/ThemeContext";
import { Icon } from "@/components/ui/Icon";

const settingsSections = [
  {
    title: "Profile",
    description: "Manage your personal information, display name, and avatar",
    href: "/settings/profile",
    icon: "user",
  },
  {
    title: "Notifications",
    description: "Configure email, push, and SMS notification preferences",
    href: "/settings/notifications",
    icon: "bell",
  },
  {
    title: "Privacy",
    description: "Control your data sharing and visibility settings",
    href: "/settings/privacy",
    icon: "shield",
  },
  {
    title: "Billing",
    description: "Manage your subscription, payment methods, and invoices",
    href: "/settings/billing",
    icon: "credit-card",
  },
  {
    title: "Connected Accounts",
    description: "Link and manage your bank accounts",
    href: "/settings/connected-accounts",
    icon: "link",
  },
  {
    title: "Security",
    description: "Two-factor authentication, sessions, and password settings",
    href: "/settings/security",
    icon: "lock",
  },
];

export default function SettingsPage() {
  const { theme, resolvedTheme } = useTheme();

  return (
    <div>
      <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
        Settings Overview
      </h2>
      <p className="text-gray-600 dark:text-slate-400 mb-8">
        Manage your account settings and preferences
      </p>

      {/* Appearance Section */}
      <div className="mb-8 p-4 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div>
              <h3 className="font-semibold text-gray-900 dark:text-white">
                Appearance
              </h3>
              <p className="text-sm text-gray-500 dark:text-slate-400">
                Current:{" "}
                {theme === "system"
                  ? `System (${resolvedTheme})`
                  : resolvedTheme}
              </p>
            </div>
          </div>
          <ThemeToggle variant="dropdown" />
        </div>
      </div>

      <div className="grid gap-4">
        {settingsSections.map((section) => (
          <Link
            key={section.href}
            href={section.href}
            className="flex items-center gap-4 p-4 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-emerald-300 dark:hover:border-emerald-600 hover:bg-emerald-50/50 dark:hover:bg-emerald-900/20 transition group"
          >
            <div className="w-12 h-12 rounded-full bg-gray-100 dark:bg-slate-700 group-hover:bg-emerald-100 dark:group-hover:bg-emerald-900/50 flex items-center justify-center text-2xl transition">
              <Icon name={section.icon} className="w-6 h-6" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-semibold text-gray-900 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition">
                {section.title}
              </h3>
              <p className="text-sm text-gray-500 dark:text-slate-400">
                {section.description}
              </p>
            </div>
            <span
              aria-hidden="true"
              className="text-gray-400 dark:text-slate-500 group-hover:text-emerald-600 transition"
            >
              →
            </span>
          </Link>
        ))}
      </div>

      <section className="mt-8 pt-8 border-t border-gray-200 dark:border-slate-700">
        <h3 className="font-semibold text-gray-900 dark:text-white mb-1">
          Your data
        </h3>
        <p className="text-sm text-gray-600 dark:text-slate-400 mb-4">
          Download a copy of your data or delete your account.
        </p>
        <Link
          href="/settings/privacy"
          className="inline-flex min-h-11 items-center px-4 py-2 text-sm font-medium border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 transition"
        >
          Open data and privacy
        </Link>
      </section>
    </div>
  );
}
