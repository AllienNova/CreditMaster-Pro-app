import type { StepData } from "./useOnboardingStep";

/** The ids are the ones POST /api/financial/income accepts. */
export const PAY_FREQUENCIES = [
  { id: "weekly", label: "Weekly" },
  { id: "biweekly", label: "Every 2 weeks" },
  { id: "semimonthly", label: "Twice a month" },
  { id: "monthly", label: "Monthly" },
];

export interface Payday {
  payFrequency: string;
  nextPayDate: string;
  payAmount: string;
  incomeName: string;
}

export const EMPTY_PAYDAY: Payday = {
  payFrequency: "",
  nextPayDate: "",
  payAmount: "",
  incomeName: "",
};

export function readPayday(saved: StepData): Payday {
  const read = (key: keyof Payday) => {
    const value = saved[key];
    return typeof value === "string" ? value : "";
  };
  return {
    payFrequency: read("payFrequency"),
    nextPayDate: read("nextPayDate"),
    payAmount: read("payAmount"),
    incomeName: read("incomeName"),
  };
}

/** Today in the user's own time zone, as YYYY-MM-DD. */
export function todayLocal(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** A bare date parses as UTC midnight, which is the day before in the US. */
export function formatPayDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export function isPaydayStarted(payday: Payday): boolean {
  return Object.values(payday).some((value) => value.trim() !== "");
}

export function paydayProblem(payday: Payday): string | null {
  const complete = Object.values(payday).every((value) => value.trim() !== "");
  if (!complete)
    return "Fill in every payday field, or clear them to add it later.";
  if (!(Number(payday.payAmount) > 0)) return "Enter a pay amount above zero.";
  if (payday.nextPayDate < todayLocal())
    return "Your next payday needs to be today or later.";
  return null;
}

export async function savePayday(payday: Payday): Promise<void> {
  const response = await fetch("/api/financial/income", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: payday.incomeName.trim(),
      amount: Number(payday.payAmount),
      frequency: payday.payFrequency,
      // Noon UTC is the same calendar day in every US time zone.
      nextPayDate: `${payday.nextPayDate}T12:00:00.000Z`,
    }),
  }).catch(() => null);
  if (!response?.ok) {
    throw new Error(
      "We couldn't save your payday. Try again, or clear it to continue.",
    );
  }
}
