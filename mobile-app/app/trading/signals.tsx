/**
 * Trading Signals: the active signals saved for this user, and a way to run
 * the rule engines on a symbol.
 *
 * The score is the engine's own number for how strongly its rules matched. It
 * was shown twice, as "Confidence" and "Strength", though the route sends one
 * value for both, and an analysis result was shown as a saved signal with an
 * id made up on the phone.
 */

import React, { useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { OrderEntrySheet } from "../../src/components/trading/OrderEntrySheet";
import {
  NOW_OR_NOT_AT_ALL,
  refusalMessage,
  refusedForCertain,
  tradingApi,
  type TradingSignal,
} from "../../src/services/api/trading";
import {
  ActionButton,
  Card,
  EmptyState,
  ErrorState,
  Figure,
  LoadingState,
  Notice,
  SectionTitle,
  ui,
} from "../../src/components/trading/TradingUi";
import { SCORE_NOTE, SignalFacts, tradeSideFor } from "../../src/components/trading/SignalFacts";
import { toSymbol } from "../../src/components/trading/priceHistory";
import { useTradingLoad } from "../../src/components/trading/useTradingLoad";
import { isNumber, percentOfRatio, sentence } from "../../src/components/trading/tradingFormat";
import type { ApiResponse } from "../../src/services/api/types";

/** The active signals. An answer without the list is a failure, not "none". */
async function loadSignals(): Promise<ApiResponse<TradingSignal[]>> {
  const res = await tradingApi.getActiveSignals();
  if (!res.success) return { success: false, error: res.error, message: res.message };
  const signals: unknown = res.data?.signals;
  return Array.isArray(signals)
    ? { success: true, data: signals as TradingSignal[] }
    : { success: false, message: "Your signals came back in a form this app can't read." };
}

export default function SignalsScreen() {
  const signals = useTradingLoad(loadSignals);
  const [traded, setTraded] = useState<TradingSignal | null>(null);
  const [dismissing, setDismissing] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const dismiss = async (signal: TradingSignal) => {
    setDismissing(signal.id);
    setNotice(null);
    const res = await tradingApi.cancelSignal(signal.id, NOW_OR_NOT_AT_ALL);
    if (!res.success) {
      setNotice(
        `The ${signal.symbol} signal was not dismissed. ${refusalMessage(res, "Try again.")}`,
      );
    }
    await signals.reload();
    setDismissing(null);
  };

  const confirmDismiss = (signal: TradingSignal) =>
    Alert.alert("Dismiss this signal?", `${signal.symbol} will leave your active signals.`, [
      { text: "Keep it", style: "cancel" },
      { text: "Dismiss", onPress: () => void dismiss(signal) },
    ]);

  const rows = signals.data ?? [];

  return (
    <View style={ui.screen}>
      <ScrollView
        contentContainerStyle={ui.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={signals.refreshing} onRefresh={signals.refresh} />
        }
      >
        <AnalyzeCard />
        {notice ? <Notice alert>{notice}</Notice> : null}

        {signals.status === "loading" ? <LoadingState label="Loading signals" /> : null}
        {signals.status === "error" ? (
          <ErrorState
            title="We couldn't load your signals"
            message={signals.message ?? ""}
            onRetry={signals.reload}
          />
        ) : null}
        {signals.status === "ready" && signals.message ? (
          <Notice alert onRetry={signals.reload}>
            {"We couldn't reload your signals. This list may be out of date."}
          </Notice>
        ) : null}
        {signals.status === "ready" && rows.length === 0 ? (
          <EmptyState
            title="No active signals"
            message="Signals saved to your account appear here until they expire or you dismiss them."
          />
        ) : null}

        {rows.length > 0 ? (
          <>
            <SectionTitle>{`Active signals (${rows.length})`}</SectionTitle>
            <Text style={ui.small}>{SCORE_NOTE}</Text>
            {rows.map((signal) => (
              <Card key={signal.id}>
                <SignalFacts signal={signal} />
                {signal.rationale ? <Text style={ui.body}>{signal.rationale}</Text> : null}
                <View style={ui.row}>
                  <ActionButton
                    label="Dismiss"
                    accessibilityLabel={`Dismiss the ${signal.symbol} signal`}
                    variant="plain"
                    busy={dismissing === signal.id}
                    disabled={dismissing !== null}
                    onPress={() => confirmDismiss(signal)}
                  />
                  <ActionButton
                    label="Trade"
                    accessibilityLabel={`Open an order form for ${signal.symbol}`}
                    onPress={() => setTraded(signal)}
                  />
                </View>
              </Card>
            ))}
          </>
        ) : null}

        <ActionButton
          label="Open a price chart"
          variant="plain"
          onPress={() => router.push("/trading/chart")}
        />
      </ScrollView>

      <OrderEntrySheet
        visible={traded !== null}
        onClose={() => setTraded(null)}
        defaultSymbol={traded?.symbol}
        defaultSide={traded ? tradeSideFor(traded) : undefined}
        currentPrice={traded?.entryPrice}
        suggestedStopLoss={traded?.stopLoss}
        suggestedTakeProfit={traded?.targets?.[0]}
      />
    </View>
  );
}

// ============================================================================
// ANALYZE A SYMBOL
// ============================================================================

interface Analysis {
  symbol: string;
  side: "long" | "short";
  score: number;
  agreement: number | null;
}

function AnalyzeCard() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<Analysis | null>(null);

  const analyze = async () => {
    const symbol = toSymbol(text);
    setResult(null);
    if (!symbol) {
      setFailure("Enter a symbol of up to 15 letters, numbers, dots or dashes.");
      return;
    }
    setFailure(null);
    setBusy(true);
    // It uses credits, so it runs once and is never queued or repeated.
    const res = await tradingApi.analyzeSymbol(symbol, undefined, undefined, NOW_OR_NOT_AT_ALL);
    const fused = res.data?.fusedSignal;
    if (res.success && fused && isNumber(fused.confidence)) {
      setResult({
        symbol,
        side: fused.side,
        score: fused.confidence,
        agreement: isNumber(fused.consensus) ? fused.consensus : null,
      });
    } else if (res.error?.code === "HTTP_402") {
      setFailure("You don't have enough credits to analyze a symbol.");
    } else {
      const unsure =
        res.success || refusedForCertain(res) || res.error?.code === "HTTP_503"
          ? ""
          : " It may still have used credits.";
      setFailure(`No result for ${symbol}. ${sentence(refusalMessage(res, "Try again later."))}${unsure}`);
    }
    setBusy(false);
  };

  return (
    <Card title="Analyze a symbol">
      <Text style={ui.body}>
        Runs trend and momentum rules on past daily prices. Each analysis uses credits. The result
        is educational. It is not advice or a forecast.
      </Text>
      <View style={ui.row}>
        <TextInput
          style={ui.input}
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => void analyze()}
          placeholder="Symbol"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={15}
          editable={!busy}
          accessibilityLabel="Symbol to analyze"
        />
        <ActionButton label="Analyze" busy={busy} onPress={() => void analyze()} />
      </View>
      {failure ? <Notice alert>{failure}</Notice> : null}
      {result ? (
        <View accessibilityLiveRegion="polite">
          <Text style={ui.subtitle}>{`Result for ${result.symbol}`}</Text>
          <Figure
            label="Rules lean"
            value={result.side === "long" ? "Long (price rising)" : "Short (price falling)"}
          />
          <Figure label="Engine score" value={percentOfRatio(result.score, { digits: 0 })} />
          {result.agreement !== null ? (
            <Figure
              label="Engines that agree"
              value={percentOfRatio(result.agreement, { digits: 0 })}
            />
          ) : null}
          <Text style={ui.small}>This result is not saved to your signals.</Text>
        </View>
      ) : null}
    </Card>
  );
}
