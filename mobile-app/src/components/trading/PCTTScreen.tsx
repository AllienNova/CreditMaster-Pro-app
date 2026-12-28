/**
 * Trendline structure: the price bars it is given, with the support and
 * resistance lines drawn through their turning points, and plain measurements
 * of both.
 *
 * With no bars it says so. It used to draw a random walk under the name AAPL
 * and build on it an "AI Analysis" with a confidence score, made here from
 * fixed weights, and a "signal" with a button to execute it. None of that came
 * from any engine, so it is gone. Every figure left is worked out from `data`.
 */

import React, { useMemo } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import Svg, { Circle, G, Line, Rect } from "react-native-svg";
import { lightTheme as theme } from "../../constants/theme";
import type { OHLCV } from "../charts/CandlestickChart";
import { Card, EmptyState, Figure, ui } from "./TradingUi";
import { day, money, percentOfRatio } from "./tradingFormat";

export interface PCTTScreenProps {
  symbol: string;
  /** Real bars, oldest first. */
  data: OHLCV[];
}

interface Pivot {
  index: number;
  price: number;
  type: "high" | "low";
}

interface Trendline {
  slope: number;
  intercept: number;
  touches: number;
}

const ATR_PERIOD = 14;
const EFFICIENCY_PERIOD = 20;
/** The longest look-back below needs one bar before its first. */
export const BARS_NEEDED = EFFICIENCY_PERIOD + 1;
const PIVOT_DEPTH = 5;
const BARS_SHOWN = 60;
const CHART_HEIGHT = 300;
const PADDING = 12;

const at = (line: Trendline, index: number) => line.slope * index + line.intercept;

/** Bars whose high (or low) beats every bar within PIVOT_DEPTH of them. */
export function findPivots(data: OHLCV[]): Pivot[] {
  const pivots: Pivot[] = [];
  for (let i = PIVOT_DEPTH; i < data.length - PIVOT_DEPTH; i++) {
    const around = data.slice(i - PIVOT_DEPTH, i + PIVOT_DEPTH + 1).filter((bar) => bar !== data[i]);
    if (around.every((bar) => bar.high < data[i].high)) {
      pivots.push({ index: i, price: data[i].high, type: "high" });
    }
    if (around.every((bar) => bar.low > data[i].low)) {
      pivots.push({ index: i, price: data[i].low, type: "low" });
    }
  }
  return pivots;
}

export function averageTrueRange(data: OHLCV[]): number {
  let sum = 0;
  for (let i = data.length - ATR_PERIOD; i < data.length; i++) {
    const before = data[i - 1].close;
    sum += Math.max(
      data[i].high - data[i].low,
      Math.abs(data[i].high - before),
      Math.abs(data[i].low - before),
    );
  }
  return sum / ATR_PERIOD;
}

/** Net move divided by total movement: 1 is a straight line, 0 went nowhere. */
export function efficiencyRatio(data: OHLCV[]): number {
  let travelled = 0;
  for (let i = data.length - EFFICIENCY_PERIOD; i < data.length; i++) {
    travelled += Math.abs(data[i].close - data[i - 1].close);
  }
  const net = Math.abs(
    data[data.length - 1].close - data[data.length - 1 - EFFICIENCY_PERIOD].close,
  );
  return travelled > 0 ? net / travelled : 0;
}

/** The line through two of the last ten turning points that most others sit on. */
export function fitTrendline(pivots: Pivot[], type: Pivot["type"], atr: number): Trendline | null {
  const points = pivots.filter((pivot) => pivot.type === type).slice(-10);
  let best: Trendline | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const slope = (points[j].price - points[i].price) / (points[j].index - points[i].index);
      const line = { slope, intercept: points[i].price - slope * points[i].index, touches: 0 };
      line.touches = points.filter((p) => Math.abs(p.price - at(line, p.index)) <= 0.15 * atr).length;
      const score = line.touches - (atr > 0 ? Math.abs(slope) / atr : 0);
      if (score > bestScore) {
        bestScore = score;
        best = line;
      }
    }
  }
  return best;
}

export function PCTTScreen({ symbol, data }: PCTTScreenProps) {
  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
      <Text accessibilityRole="header" style={ui.title}>
        {`${symbol} trendlines`}
      </Text>
      {data.length < BARS_NEEDED ? (
        <EmptyState
          title={data.length === 0 ? "No price data" : "Not enough price data"}
          message={`Trendlines need at least ${BARS_NEEDED} price bars. There ${
            data.length === 1 ? "is" : "are"
          } ${data.length} for ${symbol}.`}
        />
      ) : (
        <Structure symbol={symbol} data={data} />
      )}
    </ScrollView>
  );
}

function Structure({ symbol, data }: PCTTScreenProps) {
  const width = useWindowDimensions().width - theme.spacing.md * 2;
  const { pivots, support, resistance, efficiency, atr } = useMemo(() => {
    const range = averageTrueRange(data);
    const turns = findPivots(data);
    return {
      atr: range,
      pivots: turns,
      support: fitTrendline(turns, "low", range),
      resistance: fitTrendline(turns, "high", range),
      efficiency: efficiencyRatio(data),
    };
  }, [data]);

  const lastIndex = data.length - 1;
  const last = data[lastIndex];
  const rising = last.close > data[lastIndex - EFFICIENCY_PERIOD].close;
  const direction =
    efficiency >= 0.5
      ? rising
        ? "Mostly up"
        : "Mostly down"
      : efficiency < 0.3
        ? "Back and forth"
        : "Mixed";
  const describe = (line: Trendline | null) =>
    line
      ? `${money(at(line, lastIndex))}, touched ${line.touches} times`
      : "Too few turning points";

  return (
    <>
      <Card>
        <Text style={ui.big}>{money(last.close)}</Text>
        <Text style={ui.body}>Last close, {day(last.timestamp)}</Text>
      </Card>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={
          `${symbol} price chart. Last close ${money(last.close)}. ` +
          `Support ${describe(support)}. Resistance ${describe(resistance)}.`
        }
      >
        <Bars data={data} width={width} pivots={pivots} support={support} resistance={resistance} />
      </View>
      <Text style={ui.small}>
        The solid line is support. The dashed line is resistance. Dots mark turning points.
      </Text>
      <Card title="Measurements">
        <Figure label="Support line now" value={describe(support)} />
        <Figure label="Resistance line now" value={describe(resistance)} />
        <Figure label={`Direction over ${EFFICIENCY_PERIOD} bars`} value={direction} />
        <Figure
          label="Net move as a share of all movement"
          value={percentOfRatio(efficiency, { digits: 0 })}
        />
        <Figure label={`Average range over ${ATR_PERIOD} bars`} value={money(atr)} />
        <Text style={ui.small}>
          Worked out from past prices. They describe what happened, not what comes next, and are not
          advice to buy or sell.
        </Text>
      </Card>
    </>
  );
}

function Bars({
  data,
  width,
  pivots,
  support,
  resistance,
}: {
  data: OHLCV[];
  width: number;
  pivots: Pivot[];
  support: Trendline | null;
  resistance: Trendline | null;
}) {
  const first = Math.max(0, data.length - BARS_SHOWN);
  const shown = data.slice(first);
  const low = Math.min(...shown.map((bar) => bar.low));
  const high = Math.max(...shown.map((bar) => bar.high));
  const step = (width - PADDING * 2) / shown.length;
  const x = (index: number) => PADDING + (index - first + 0.5) * step;
  const y = (price: number) =>
    PADDING + (1 - (price - low) / (high - low || 1)) * (CHART_HEIGHT - PADDING * 2);
  const ends = { x1: x(first), x2: x(data.length - 1) };
  const heights = (line: Trendline) => ({
    y1: y(at(line, first)),
    y2: y(at(line, data.length - 1)),
  });

  return (
    <Svg width={width} height={CHART_HEIGHT}>
      <Rect x={0} y={0} width={width} height={CHART_HEIGHT} fill={theme.colors.surface} />
      {shown.map((bar, i) => {
        const up = bar.close >= bar.open;
        const color = up ? theme.colors.success : theme.colors.error;
        const top = y(Math.max(bar.open, bar.close));
        const height = Math.max(y(Math.min(bar.open, bar.close)) - top, 1);
        return (
          <G key={bar.timestamp}>
            <Line
              x1={x(first + i)}
              x2={x(first + i)}
              y1={y(bar.high)}
              y2={y(bar.low)}
              stroke={color}
            />
            {/* Hollow when it closed higher, so colour is not the only sign. */}
            <Rect
              x={x(first + i) - step * 0.4}
              y={top}
              width={step * 0.8}
              height={height}
              fill={up ? theme.colors.surface : color}
              stroke={color}
            />
          </G>
        );
      })}
      {support ? (
        <Line {...ends} {...heights(support)} stroke={theme.colors.text} strokeWidth={2} />
      ) : null}
      {resistance ? (
        <Line
          {...ends}
          {...heights(resistance)}
          stroke={theme.colors.text}
          strokeWidth={2}
          strokeDasharray="6,4"
        />
      ) : null}
      {pivots
        .filter((pivot) => pivot.index >= first)
        .map((pivot) => (
          <Circle
            key={`${pivot.type}-${pivot.index}`}
            cx={x(pivot.index)}
            cy={y(pivot.price)}
            r={3}
            fill={theme.colors.gray600}
          />
        ))}
    </Svg>
  );
}

export default PCTTScreen;
