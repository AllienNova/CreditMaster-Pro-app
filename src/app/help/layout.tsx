"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const HELP_NAV_ITEMS = [
  { href: "/help", label: "Common questions" },
  { href: "/help/contact", label: "Contact us" },
] as const;

export default function HelpLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
          Help
        </h1>
        <nav
          aria-label="Help"
          className="mt-6 flex gap-6 border-b border-gray-200 dark:border-slate-700"
        >
          {HELP_NAV_ITEMS.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`-mb-px flex min-h-[44px] items-center border-b-2 text-sm font-medium ${
                  isActive
                    ? "border-emerald-700 text-emerald-700 dark:border-emerald-400 dark:text-emerald-400"
                    : "border-transparent text-gray-700 hover:text-gray-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="py-8">{children}</div>
      </div>
    </div>
  );
}
