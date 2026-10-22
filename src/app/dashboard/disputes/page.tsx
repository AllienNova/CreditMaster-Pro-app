import { redirect } from "next/navigation";

/**
 * /dashboard/disputes duplicated /disputes (same /api/disputes list, a second
 * design) and was reachable only from the retired dispute "wizard". One list
 * lives at /disputes; old links land there.
 */
export default function DashboardDisputesRedirect(): never {
  redirect("/disputes");
}
