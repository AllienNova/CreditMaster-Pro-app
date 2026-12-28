/** What a saved signal says, in words. */

import React from "react";
import { Text, View } from "react-native";
import type { SignalSource, TradingSignal } from "../../services/api/trading";
import { Badge, Figure, sideTint, ui } from "./TradingUi";
import { isNumber, money, percentOfRatio, plainWords } from "./tradingFormat";

/**
 * The route sends 0.7 for a signal saved without a score and does not say so,
 * so a 70% on screen may be nobody's score. That has to be said wherever the
 * score is.
 */
export const SCORE_NOTE =
  "The engine score is how strongly the rules matched. It is not the chance of a gain. A signal saved without a score shows as 70%.";

const SOURCES: Record<SignalSource, string> = {
  pctt: "Trendline rules",
  rule: "Indicator rules",
  ml: "Statistical model",
  llm: "AI language model",
  fused: "Combined engines",
};

/** Leaving a long position means selling; leaving a short means buying. */
export function tradeSideFor(signal: Pick<TradingSignal, "type" | "side">): "buy" | "sell" {
  const opensLong = signal.side === "long";
  return (signal.type === "exit" ? !opensLong : opensLong) ? "buy" : "sell";
}

export function SignalFacts({ signal }: { signal: TradingSignal }) {
  const targets = (signal.targets ?? []).filter(isNumber);
  return (
    <>
      <View style={ui.spread}>
        <Text accessibilityRole="header" style={ui.subtitle}>
          {signal.symbol}
        </Text>
        <Badge label={describeSide(signal)} tint={sideTint(signal.side)} />
      </View>
      <Figure label="Source" value={SOURCES[signal.source] ?? plainWords(String(signal.source))} />
      <Figure label="Engine score" value={percentOfRatio(signal.confidence, { digits: 0 })} />
      {isNumber(signal.entryPrice) ? (
        <Figure label="Entry price" value={money(signal.entryPrice)} />
      ) : null}
      {isNumber(signal.stopLoss) ? (
        <Figure label="Stop loss" value={money(signal.stopLoss)} />
      ) : null}
      {targets.map((target, index) => (
        <Figure
          key={index}
          label={targets.length > 1 ? `Target price ${index + 1}` : "Target price"}
          value={money(target)}
        />
      ))}
    </>
  );
}

export function describeSide(signal: Pick<TradingSignal, "type" | "side">): string {
  const side = signal.side === "long" ? "Long" : "Short";
  return `${side} ${signal.type === "exit" ? "exit" : "entry"}`;
}
