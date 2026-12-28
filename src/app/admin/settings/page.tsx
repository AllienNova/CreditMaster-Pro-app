/**
 * Where each platform setting is controlled.
 *
 * This page and /admin/config used to offer switches for maintenance mode,
 * sign-ups, rate limits and lockouts. Nothing read them, and both pages said
 * "saved" regardless (SF-26). Controls come back when a stored, enforced
 * setting exists behind them.
 */

import {
  BODY_CLASS,
  PANEL_CLASS,
  PageHeader,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";

export const metadata = { title: "Admin settings | Fynvita" };

const SETTINGS = [
  { name: "Maintenance mode", where: "Not built. There is no switch that closes the site to members." },
  { name: "New sign-ups", where: "Set in the Supabase project, under Authentication." },
  { name: "Feature flags", where: "Stored in the feature_flags database table. There is no screen for editing them yet." },
  { name: "Plans, prices and AI credits", where: "Defined in the code. A change needs a release." },
  { name: "Stripe test or live mode", where: "Follows the Stripe key in the server environment." },
  { name: "Rate limits", where: "Defined in the code. A change needs a release." },
] as const;

export default function AdminSettingsPage() {
  return (
    <div>
      <PageHeader title="Settings">
        Platform settings cannot be changed from the admin area yet. This is where each one is
        controlled today.
      </PageHeader>
      <dl className={`max-w-3xl divide-y divide-gray-200 dark:divide-slate-700 ${PANEL_CLASS}`}>
        {SETTINGS.map(({ name, where }) => (
          <div key={name} className="py-4 first:pt-0 last:pb-0">
            <dt className={SUBHEADING_CLASS}>{name}</dt>
            <dd className={`mt-1 ${BODY_CLASS}`}>{where}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
