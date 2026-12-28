/**
 * Price chart for one symbol, drawn only from bars the server returned.
 *
 * It used to draw a Math.random() walk around a hardcoded base price, under
 * the symbol the reader typed, and offer to buy and sell at that price. The
 * bars are now the provider's own; when there are none it says so.
 *
 * There are no Buy and Sell buttons. The page that hosts this
 * (app/investments/trading.tsx) answers them with "Order Placed" and sends
 * nothing, so pressing them told people they had traded when they had not.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, Text, TextInput, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { lightTheme as theme } from "../../constants/theme";
import { CandlestickChart, type OHLCV } from "../charts/CandlestickChart";
import { RSIChart } from "../charts/RSIChart";
import { MACDChart } from "../charts/MACDChart";
import {
  TIMEFRAMES,
  calculateMACD,
  calculateRSI,
  loadPriceHistory,
  toSymbol,
  type Timeframe,
} from "./priceHistory";
import {
  ActionButton,
  Card,
  ChoiceChip,
  EmptyState,
  ErrorState,
  Figure,
  LoadingState,
  Notice,
  SectionTitle,
  ui,
} from "./TradingUi";
import { useTradingLoad } from "./useTradingLoad";
import { day, dayAndTime, decimal, money, percent } from "./tradingFormat";

export type { Timeframe } from "./priceHistory";

export interface TradingChartScreenProps {
  /** Empty shows the symbol field on its own. */
  symbol: string;
  onSymbolChange?: (symbol: string) => void;
  onTimeframeChange?: (timeframe: Timeframe) => void;
  /** Never called: see the note at the top of this file. */
  onBuy?: (price: number) => void;
  /** Never called: see the note at the top of this file. */
  onSell?: (price: number) => void;
}

const INDICATORS = [
  { key: "sma", label: "SMA", name: "Moving averages, 20 and 50 bars" },
  { key: "ema", label: "EMA", name: "Exponential averages, 12 and 26 bars" },
  { key: "rsi", label: "RSI", name: "Relative strength index, 14 bars" },
  { key: "macd", label: "MACD", name: "MACD, 12, 26 and 9 bars" },
] as const;
type IndicatorKey = (typeof INDICATORS)[number]["key"];

/** Bars each indicator needs before it can be drawn at all. */
const BARS_NEEDED: Record<IndicatorKey, number> = { sma: 20, ema: 26, rsi: 16, macd: 35 };

export function TradingChartScreen({
  symbol: givenSymbol,
  onSymbolChange,
  onTimeframeChange,
}: TradingChartScreenProps) {
  const [symbol, setSymbol] = useState(() => toSymbol(givenSymbol) ?? "");
  const [timeframe, setTimeframe] = useState<Timeframe>("1d");

  useEffect(() => setSymbol(toSymbol(givenSymbol) ?? ""), [givenSymbol]);

  const changeSymbol = (next: string) => {
    setSymbol(next);
    onSymbolChange?.(next);
  };
  const changeTimeframe = (next: Timeframe) => {
    setTimeframe(next);
    onTimeframeChange?.(next);
  };

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
      <SymbolField symbol={symbol} onSubmit={changeSymbol} />
      {symbol ? (
        <>
          <Text accessibilityRole="header" style={ui.title}>
            {symbol}
          </Text>
          <View style={ui.row}>
            {TIMEFRAMES.map((option) => (
              <ChoiceChip
                key={option.value}
                label={option.label}
                accessibilityLabel={`${option.label} bars`}
                selected={timeframe === option.value}
                onPress={() => changeTimeframe(option.value)}
              />
            ))}
          </View>
          <PriceChart symbol={symbol} timeframe={timeframe} />
        </>
      ) : (
        <EmptyState
          title="Pick a symbol to chart"
          message="Enter a stock or fund symbol above to see its price history."
        />
      )}
    </ScrollView>
  );
}

function SymbolField({
  symbol,
  onSubmit,
}: {
  symbol: string;
  onSubmit: (symbol: string) => void;
}) {
  const [text, setText] = useState(symbol);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => setText(symbol), [symbol]);

  const submit = () => {
    const next = toSymbol(text);
    setInvalid(next === null);
    if (next) onSubmit(next);
  };

  return (
    <View style={{ gap: theme.spacing.sm }}>
      <View style={ui.row}>
        <TextInput
          style={ui.input}
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          placeholder="Symbol"
          placeholderTextColor={theme.colors.gray500}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={15}
          returnKeyType="search"
          accessibilityLabel="Symbol to chart"
        />
        <ActionButton label="Show chart" onPress={submit} />
      </View>
      {invalid ? (
        <Notice alert>
          Enter a symbol of up to 15 letters, numbers, dots or dashes.
        </Notice>
      ) : null}
    </View>
  );
}

function PriceChart({ symbol, timeframe }: { symbol: string; timeframe: Timeframe }) {
  const load = useCallback(() => loadPriceHistory(symbol, timeframe), [symbol, timeframe]);
  const history = useTradingLoad(load, "The price history did not load. Try again in a moment.");

  if (history.status === "loading") {
    return <LoadingState label={`Loading ${symbol} prices`} />;
  }
  if (history.status === "error") {
    return (
      <ErrorState
        title={`We couldn't load prices for ${symbol}`}
        message={history.message ?? ""}
        onRetry={history.reload}
      />
    );
  }
  if (!history.data || history.data.length === 0) {
    return (
      <EmptyState
        title={`No price history for ${symbol}`}
        message="The market data provider returned no bars. Check the symbol, or try a longer time frame."
      />
    );
  }
  return <Bars symbol={symbol} timeframe={timeframe} bars={history.data} />;
}

function Bars({
  symbol,
  timeframe,
  bars,
}: {
  symbol: string;
  timeframe: Timeframe;
  bars: OHLCV[];
}) {
  const width = useWindowDimensions().width - theme.spacing.md * 2;
  const [picked, setPicked] = useState<OHLCV | null>(null);
  const [shown, setShown] = useState<Record<IndicatorKey, boolean>>({
    sma: true,
    ema: false,
    rsi: false,
    macd: false,
  });
  const rsi = useMemo(() => calculateRSI(bars), [bars]);
  const macd = useMemo(() => calculateMACD(bars), [bars]);

  const last = bars[bars.length - 1];
  const previous = bars.length > 1 ? bars[bars.length - 2] : null;
  const change = previous ? last.close - previous.close : null;
  const changePercent = change !== null && previous?.close ? (change / previous.close) * 100 : null;
  const high = Math.max(...bars.map((bar) => bar.high));
  const low = Math.min(...bars.map((bar) => bar.low));
  const when = timeframe === "1d" || timeframe === "1w" ? day : dayAndTime;
  const bar = picked ?? last;
  const enough = (key: IndicatorKey) => shown[key] && bars.length >= BARS_NEEDED[key];
  const short = INDICATORS.filter((i) => shown[i.key] && bars.length < BARS_NEEDED[i.key]);
  const summary =
    `${symbol} price chart. ${bars.length} bars from ${when(bars[0].timestamp)} to ` +
    `${when(last.timestamp)}. Last close ${money(last.close)}. ` +
    `Highest ${money(high)}, lowest ${money(low)}.`;

  return (
    <>
      <Card>
        <Text style={ui.big}>{money(last.close)}</Text>
        <Text style={ui.body}>Last close, {when(last.timestamp)}</Text>
        <Figure
          label="Change from the bar before"
          value={`${money(change, { signed: true })} (${percent(changePercent, { signed: true })})`}
        />
        <Text style={ui.small}>Prices can be delayed. They are not a live quote.</Text>
      </Card>

      <View accessible accessibilityRole="image" accessibilityLabel={summary}>
        <CandlestickChart
          data={bars}
          width={width}
          height={280}
          showVolume={bars.some((b) => b.volume > 0)}
          onCandleSelect={setPicked}
          indicators={{
            sma: enough("sma")
              ? [
                  { period: 20, color: theme.colors.secondaryDark },
                  { period: 50, color: theme.colors.warning },
                ]
              : undefined,
            ema: enough("ema")
              ? [
                  { period: 12, color: theme.colors.accent },
                  { period: 26, color: theme.colors.error },
                ]
              : undefined,
          }}
        />
      </View>

      <Card title={picked ? "Selected bar" : "Latest bar"}>
        <Figure label="Time" value={when(bar.timestamp)} />
        <Figure label="Open" value={money(bar.open)} />
        <Figure label="High" value={money(bar.high)} />
        <Figure label="Low" value={money(bar.low)} />
        <Figure label="Close" value={money(bar.close)} />
        <Figure label="Volume" value={bar.volume.toLocaleString("en-US")} />
      </Card>

      <SectionTitle>Indicators</SectionTitle>
      <View style={ui.row}>
        {INDICATORS.map(({ key, label, name }) => (
          <ChoiceChip
            key={key}
            role="switch"
            label={label}
            accessibilityLabel={name}
            selected={shown[key]}
            onPress={() => setShown((prev) => ({ ...prev, [key]: !prev[key] }))}
          />
        ))}
      </View>
      {short.length > 0 ? (
        <Notice>
          {`Not enough bars to work out ${short.map((i) => i.label).join(", ")}. Try another time frame.`}
        </Notice>
      ) : null}
      {enough("rsi") ? (
        <Card title="RSI (14)">
          <Figure label="Latest" value={decimal(rsi[rsi.length - 1].value, 1)} />
          <RSIChart data={rsi} width={width - theme.spacing.xl} height={100} />
        </Card>
      ) : null}
      {enough("macd") ? (
        <Card title="MACD (12, 26, 9)">
          <Figure label="MACD" value={decimal(macd[macd.length - 1].macd)} />
          <Figure label="Signal" value={decimal(macd[macd.length - 1].signal)} />
          <MACDChart data={macd} width={width - theme.spacing.xl} height={120} />
        </Card>
      ) : null}
      <Text style={ui.small}>
        Indicators are arithmetic on past prices. They do not say what a price will do next.
      </Text>
      <ActionButton
        label="Practise with paper trading"
        variant="plain"
        onPress={() => router.push("/trading/paper")}
      />
    </>
  );
}

export default TradingChartScreen;
