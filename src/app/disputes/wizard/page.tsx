import { redirect } from "next/navigation";

/**
 * The old dispute "wizard" simulated submission: it waited 1.5 s and showed
 * "Dispute Submitted!" without calling any API, so users believed a bureau
 * dispute had been filed when nothing had happened. The real, API-backed flow
 * lives at /disputes/new (CreateDisputeForm → /api/disputes). Old links and
 * bookmarks land there instead.
 */
export default function DisputeWizardRedirect(): never {
  redirect("/disputes/new");
}
