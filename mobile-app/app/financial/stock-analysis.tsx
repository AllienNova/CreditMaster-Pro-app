/**
 * Old deep links land here. With no symbol there is nothing to analyze, so the
 * person picks one on the research screen.
 */

import { Redirect, useLocalSearchParams } from "expo-router";

export default function StockAnalysisRedirect() {
  const { symbol } = useLocalSearchParams<{ symbol?: string }>();
  if (!symbol) return <Redirect href="/investments/research" />;
  return <Redirect href={`/investments/analyze/${encodeURIComponent(symbol)}`} />;
}
