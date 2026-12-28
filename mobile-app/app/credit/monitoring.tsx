import { Redirect } from "expo-router";

/** Credit monitoring has one screen, /monitoring. */
export default function CreditMonitoringRedirect() {
  return <Redirect href="/monitoring" />;
}
