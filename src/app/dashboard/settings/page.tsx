import { redirect } from "next/navigation";

/**
 * /dashboard/settings was a second, disconnected settings page: it pre-filled
 * "John Doe / john@example.com" for every user and "saved" on a timer without
 * calling any API. Settings live in one place — /settings — whose profile,
 * notification and privacy tabs are backed by real endpoints.
 */
export default function DashboardSettingsRedirect(): never {
  redirect("/settings/profile");
}
