/**
 * Chart: the price history of one symbol, or a field to pick one.
 *
 * The candles, the RSI, the MACD and the moving averages here were all typed
 * in or random. See src/components/trading/TradingChartScreen.tsx for where
 * the prices come from now.
 */

import React, { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { TradingChartScreen } from "../../src/components/trading/TradingChartScreen";

export default function ChartScreen() {
  const params = useLocalSearchParams<{ symbol?: string }>();
  const [symbol, setSymbol] = useState(params.symbol ?? "");
  return <TradingChartScreen symbol={symbol} onSymbolChange={setSymbol} />;
}
