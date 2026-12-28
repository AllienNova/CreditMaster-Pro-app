/**
 * Withdrawn (SF-28): this screen showed invented figures. The app has no
 * source for them, so the route only forwards. The file is safe to delete.
 */

import { Redirect } from "expo-router";

export default function WithdrawnRecommendation() {
  return <Redirect href="/investments/research" />;
}
