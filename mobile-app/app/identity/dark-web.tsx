import { Redirect } from "expo-router";

/** Dark web monitoring does not exist yet. The identity screen says so. */
export default function DarkWebRedirect() {
  return <Redirect href="/identity" />;
}
