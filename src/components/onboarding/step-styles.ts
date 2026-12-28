/** Shared by the setup screens. Kept out of the client file so server pages can read it. */
export const PRIMARY_BUTTON =
  "inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-600 px-6 py-3 font-medium text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50";
export const SECONDARY_BUTTON =
  "inline-flex min-h-[44px] items-center justify-center rounded-lg border border-gray-300 px-6 py-3 text-gray-700 transition hover:bg-gray-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700";
export const CARD =
  "rounded-xl border border-gray-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-800";
export const INPUT =
  "w-full rounded-lg border bg-white px-4 py-2 text-gray-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500 dark:bg-slate-900 dark:text-white";

/** Selected and unselected look for the wizard's toggle buttons. */
export function choiceClass(selected: boolean): string {
  return selected
    ? "border-emerald-500 bg-emerald-50"
    : "border-gray-200 hover:border-gray-300 dark:border-slate-600";
}
