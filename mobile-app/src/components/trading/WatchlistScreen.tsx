/**
 * A watchlist drawn from the items it is given. It fetches nothing and makes
 * nothing up: a price it is not given reads "Not available", and the buy and
 * sell buttons appear only when the caller handles them.
 */

import React, { useMemo, useState } from "react";
import { FlatList, RefreshControl, Text, TextInput, TouchableOpacity, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { lightTheme as theme } from "../../constants/theme";
import {
  ActionButton,
  ChoiceChip,
  EmptyState,
  ErrorState,
  LoadingState,
  SectionTitle,
  ui,
} from "./TradingUi";
import { isNumber, money, percent, percentOfRatio, plainWords } from "./tradingFormat";

export interface WatchlistItem {
  symbol: string;
  name: string;
  price: number | null;
  changePercent: number | null;
  signal?: "buy" | "sell" | "hold";
  /** How strongly the engine's rules matched, from 0 to 1. */
  signalStrength?: number;
  priceHistory: number[];
}

export interface WatchlistScreenProps {
  items: WatchlistItem[];
  onItemPress?: (symbol: string) => void;
  onTradePress?: (symbol: string, side: "buy" | "sell") => void;
  onRefresh?: () => Promise<void>;
  loading?: boolean;
  /** Set when the items could not be loaded, so a failure is not an empty list. */
  error?: string | null;
}

const SORTS = ["symbol", "change", "signal"] as const;
type Sort = (typeof SORTS)[number];

const SIGNAL_ORDER = { buy: 0, hold: 1, sell: 2 } as const;
const signalRank = (item: WatchlistItem) => (item.signal ? SIGNAL_ORDER[item.signal] : 3);
/** Unknown changes go last instead of counting as zero. */
const changeRank = (item: WatchlistItem) =>
  isNumber(item.changePercent) ? -item.changePercent : Infinity;

function compare(sort: Sort, a: WatchlistItem, b: WatchlistItem): number {
  const rank = sort === "signal" ? signalRank : changeRank;
  if (sort !== "symbol" && rank(a) !== rank(b)) return rank(a) < rank(b) ? -1 : 1;
  return a.symbol.localeCompare(b.symbol);
}

export function WatchlistScreen({
  items,
  onItemPress,
  onTradePress,
  onRefresh,
  loading = false,
  error = null,
}: WatchlistScreenProps) {
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [sort, setSort] = useState<Sort>("symbol");

  const found = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    return items
      .filter((item) => `${item.symbol} ${item.name}`.toLowerCase().includes(wanted))
      .sort((a, b) => compare(sort, a, b));
  }, [items, search, sort]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh?.();
    } finally {
      setRefreshing(false);
    }
  };

  if (loading && items.length === 0) return <LoadingState label="Loading your watchlist" />;
  if (error) {
    return (
      <ErrorState
        title="We couldn't load your watchlist"
        message={error}
        onRetry={onRefresh ? () => void refresh() : undefined}
      />
    );
  }

  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={ui.content}
      data={found}
      keyExtractor={(item) => item.symbol}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />
        ) : undefined
      }
      renderItem={({ item }) => (
        <WatchlistRow item={item} onItemPress={onItemPress} onTradePress={onTradePress} />
      )}
      ListHeaderComponent={
        <View style={{ gap: theme.spacing.md }}>
          <SectionTitle>Watchlist</SectionTitle>
          <TextInput
            style={ui.input}
            value={search}
            onChangeText={setSearch}
            placeholder="Search symbols"
            placeholderTextColor={theme.colors.gray500}
            accessibilityLabel="Search your watchlist"
            autoCorrect={false}
          />
          <View style={ui.row}>
            <Text style={ui.body}>Sort by</Text>
            {SORTS.map((option) => (
              <ChoiceChip
                key={option}
                label={plainWords(option)}
                accessibilityLabel={`Sort by ${option}`}
                selected={sort === option}
                onPress={() => setSort(option)}
              />
            ))}
          </View>
          <Text style={ui.small} accessibilityLiveRegion="polite">
            {`${found.length} of ${items.length} symbols`}
          </Text>
        </View>
      }
      ListEmptyComponent={
        items.length === 0 ? (
          <EmptyState title="Your watchlist is empty" message="Symbols you add appear here." />
        ) : (
          <EmptyState title="No matching symbols" message="Try another symbol or name." />
        )
      }
    />
  );
}

function WatchlistRow({
  item,
  onItemPress,
  onTradePress,
}: Pick<WatchlistScreenProps, "onItemPress" | "onTradePress"> & { item: WatchlistItem }) {
  const change = percent(item.changePercent, { signed: true });
  const signal = item.signal
    ? `Signal: ${item.signal}${
        isNumber(item.signalStrength)
          ? `, engine score ${percentOfRatio(item.signalStrength, { digits: 0 })}`
          : ""
      }`
    : null;
  const facts = (
    <>
      <View style={ui.spread}>
        <View style={ui.grow}>
          <Text style={ui.subtitle}>{item.symbol}</Text>
          <Text style={ui.small}>{item.name}</Text>
        </View>
        <Sparkline data={item.priceHistory} />
        <View>
          <Text style={ui.subtitle}>{money(item.price)}</Text>
          <Text style={ui.body}>{change}</Text>
        </View>
      </View>
      {signal ? <Text style={ui.small}>{signal}</Text> : null}
    </>
  );
  const spoken = [`${item.symbol}, ${item.name}`, `Price ${money(item.price)}`, `Change ${change}`, signal]
    .filter(Boolean)
    .join(". ");

  return (
    <View style={ui.card}>
      {onItemPress ? (
        <TouchableOpacity
          style={{ minHeight: 44 }}
          accessibilityRole="button"
          accessibilityLabel={spoken}
          onPress={() => onItemPress(item.symbol)}
        >
          {facts}
        </TouchableOpacity>
      ) : (
        <View accessible accessibilityLabel={spoken}>
          {facts}
        </View>
      )}
      {onTradePress ? (
        <View style={ui.row}>
          <ActionButton
            label="Buy"
            accessibilityLabel={`Buy ${item.symbol}`}
            variant="plain"
            onPress={() => onTradePress(item.symbol, "buy")}
          />
          <ActionButton
            label="Sell"
            accessibilityLabel={`Sell ${item.symbol}`}
            variant="plain"
            onPress={() => onTradePress(item.symbol, "sell")}
          />
        </View>
      ) : null}
    </View>
  );
}

const SPARK = { width: 60, height: 24 };

function Sparkline({ data }: { data: number[] }) {
  if (data.length < 2) return null;
  const min = Math.min(...data);
  const range = Math.max(...data) - min || 1;
  const path = data
    .map((value, index) => {
      const x = (index / (data.length - 1)) * SPARK.width;
      const y = SPARK.height - ((value - min) / range) * SPARK.height;
      return `${index === 0 ? "M" : "L"} ${x} ${y}`;
    })
    .join(" ");
  return (
    <Svg width={SPARK.width} height={SPARK.height}>
      <Path d={path} fill="none" stroke={theme.colors.gray600} strokeWidth={1.5} />
    </Svg>
  );
}

export default WatchlistScreen;
