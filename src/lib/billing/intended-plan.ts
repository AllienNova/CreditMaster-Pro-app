/**
 * Carries the plan a visitor picked on /pricing through signup and onboarding
 * to checkout. Pricing CTAs link to /auth/signup?plan=<id>; without this the
 * choice was dropped and every new user silently landed on Free.
 *
 * sessionStorage, not a cookie: it is a UI hint, never an entitlement — the
 * server decides the plan when Stripe confirms payment.
 */
const KEY = "fynvita.intendedPlan";
const PLAN_ID = /^[a-z0-9_-]{1,32}$/;

export function rememberIntendedPlan(planId: string | null | undefined): void {
  if (!planId || planId === "free" || !PLAN_ID.test(planId)) return;
  try {
    window.sessionStorage.setItem(KEY, planId);
  } catch {
    /* storage unavailable (private mode) — the choice is simply not carried */
  }
}

export function readIntendedPlan(): string | null {
  try {
    const v = window.sessionStorage.getItem(KEY);
    return v && PLAN_ID.test(v) ? v : null;
  } catch {
    return null;
  }
}

export function clearIntendedPlan(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
