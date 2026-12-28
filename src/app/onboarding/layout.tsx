"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { CheckIcon } from "@heroicons/react/24/outline";
import { FadeIn } from "@/components/ui/animations";

const STEPS = [
  { path: "/onboarding", label: "Welcome" },
  { path: "/onboarding/profile", label: "Profile" },
  { path: "/onboarding/goals", label: "Goals" },
  { path: "/onboarding/connect", label: "Connect" },
  { path: "/onboarding/complete", label: "Finish" },
];

function circleClass(index: number, current: number): string {
  if (index > current)
    return "bg-gray-200 text-gray-700 dark:bg-slate-700 dark:text-slate-200";
  const ring = index === current ? " ring-4 ring-emerald-100" : "";
  return `bg-emerald-600 text-white${ring}`;
}

export default function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const current = Math.max(
    0,
    STEPS.findIndex((s) => s.path === pathname),
  );

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900">
      <header className="border-b border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-800">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4">
          <Link
            href="/"
            className="flex items-center gap-2 text-2xl font-bold text-gray-900 dark:text-white"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-sm font-bold text-white"
            >
              F
            </span>
            Fynvita
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex min-h-[44px] items-center text-sm text-gray-600 underline underline-offset-2 hover:text-gray-900 dark:text-slate-300 dark:hover:text-white"
          >
            Skip for now
          </Link>
        </div>
      </header>

      <nav
        aria-label="Setup progress"
        className="border-b border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-800"
      >
        <div className="mx-auto max-w-4xl px-4 py-6">
          <p className="mb-4 text-sm font-semibold text-gray-900 dark:text-white">
            Step {current + 1} of {STEPS.length}: {STEPS[current].label}
          </p>
          {/* Every step but the last grows, so the connectors take whatever
              width is left. Fixed widths pushed the page 144px sideways on a
              390px phone. */}
          <ol className="flex items-start">
            {STEPS.map((step, i) => (
              <li
                key={step.path}
                aria-current={i === current ? "step" : undefined}
                className={`flex items-center ${i < STEPS.length - 1 ? "flex-1" : ""}`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-medium ${circleClass(i, current)}`}
                >
                  <span className="sr-only">
                    {step.label}
                    {i < current ? ", done" : ""}
                  </span>
                  <span aria-hidden="true">
                    {i < current ? <CheckIcon className="h-5 w-5" /> : i + 1}
                  </span>
                </span>
                {i < STEPS.length - 1 && (
                  <span
                    aria-hidden="true"
                    className={`mx-1 h-1 min-w-2 flex-1 sm:mx-2 ${
                      i < current
                        ? "bg-emerald-500"
                        : "bg-gray-200 dark:bg-slate-700"
                    }`}
                  />
                )}
              </li>
            ))}
          </ol>
        </div>
      </nav>

      <main className="mx-auto max-w-4xl px-4 py-12">
        <FadeIn key={pathname}>{children}</FadeIn>
      </main>
    </div>
  );
}
