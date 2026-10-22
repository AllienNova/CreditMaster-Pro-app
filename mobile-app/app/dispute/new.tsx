import { Redirect } from "expo-router";

/**
 * /dispute/new used to be a scripted "AI chat" that replied on setTimeout,
 * printed "Dispute letter generated!" and then "submitted" by navigating to
 * the disputes tab — no API call, no store write. Users believed a bureau
 * dispute had been filed when nothing had happened.
 *
 * The real, store-backed flow is /dispute/create. Old links land there.
 */
export default function NewDisputeRedirect() {
  return <Redirect href="/dispute/create" />;
}
