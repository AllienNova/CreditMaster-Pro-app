/**
 * Positions: what this user holds, at the price last stored for each one, and
 * a way to mark a position closed.
 *
 * Closing here changes Fynvita's record only. The route books the close at the
 * stored price and sends no order to a broker, so the wording says that; it
 * used to promise a close "at market price".
 */

import React, { useCallback, useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { useAuthStore } from "../../src/store/authStore";
import { refusalMessage, refusedForCertain, tradingApi } from "../../src/services/api/trading";
import {
  loadOwnPositions,
  totalsOf,
  type OwnPosition,
} from "../../src/components/trading/ownPositions";
import {
  ActionButton,
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Figure,
  LoadingState,
  Notice,
  SectionTitle,
  sideTint,
  ui,
} from "../../src/components/trading/TradingUi";
import { useTradingLoad } from "../../src/components/trading/useTradingLoad";
import {
  isNumber,
  money,
  percentOfRatio,
  quantity,
} from "../../src/components/trading/tradingFormat";

type CloseResult = "closed" | "refused" | "unconfirmed";

const RECORD_ONLY =
  "This updates your Fynvita record only. It does not send an order to your broker.";

export default function PositionsScreen() {
  const userId = useAuthStore((state) => state.user?.id);
  const load = useCallback(() => loadOwnPositions(userId), [userId]);
  const positions = useTradingLoad(load);
  const [closing, setClosing] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; alert: boolean } | null>(null);

  const closeOne = async (
    position: OwnPosition,
  ): Promise<{ result: CloseResult; reason: string }> => {
    const res = await tradingApi.closePosition(position.id);
    if (res.success) return { result: "closed", reason: "" };
    return refusedForCertain(res)
      ? { result: "refused", reason: refusalMessage(res, "The server refused.") }
      : { result: "unconfirmed", reason: "" };
  };

  const closeAndReport = async (targets: OwnPosition[], busyKey: string) => {
    setClosing(busyKey);
    setNotice(null);
    const closed: string[] = [];
    const refused: string[] = [];
    const unconfirmed: string[] = [];
    // One at a time, by id. The server's "close all" would close every
    // position in its shared memory, including other people's.
    for (const target of targets) {
      const { result, reason } = await closeOne(target);
      if (result === "closed") closed.push(target.symbol);
      else if (result === "refused") refused.push(`${target.symbol} (${reason})`);
      else unconfirmed.push(target.symbol);
    }
    const parts = [
      closed.length ? `Marked closed: ${closed.join(", ")}.` : "",
      refused.length ? `Not closed: ${refused.join(", ")}.` : "",
      unconfirmed.length
        ? `We couldn't confirm: ${unconfirmed.join(", ")}. Check the list below before trying again.`
        : "",
    ];
    setNotice({
      text: parts.filter(Boolean).join(" "),
      alert: refused.length + unconfirmed.length > 0,
    });
    await positions.reload();
    setClosing(null);
  };

  const confirmClose = (position: OwnPosition) =>
    Alert.alert(
      `Mark ${position.symbol} closed?`,
      `${quantity(position.quantity)} shares will be recorded as closed at the last stored price, ${money(position.currentPrice)}. ${RECORD_ONLY}`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Mark closed",
          style: "destructive",
          onPress: () => void closeAndReport([position], position.id),
        },
      ],
    );

  const confirmCloseAll = (all: OwnPosition[]) =>
    Alert.alert(
      `Mark all ${all.length} positions closed?`,
      `Each will be recorded as closed at its last stored price. ${RECORD_ONLY}`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Mark all closed",
          style: "destructive",
          onPress: () => void closeAndReport(all, "all"),
        },
      ],
    );

  const rows = positions.data ?? [];
  const totals = totalsOf(rows);

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={ui.content}
      refreshControl={
        <RefreshControl refreshing={positions.refreshing} onRefresh={positions.refresh} />
      }
    >
      {notice ? <Notice alert={notice.alert}>{notice.text}</Notice> : null}

      {positions.status === "loading" ? <LoadingState label="Loading positions" /> : null}

      {positions.status === "error" ? (
        <ErrorState
          title="We couldn't load your positions"
          message={positions.message ?? ""}
          onRetry={positions.reload}
        />
      ) : null}

      {positions.status === "ready" && positions.message ? (
        <Notice alert onRetry={positions.reload}>
          {"We couldn't reload your positions. This list may be out of date."}
        </Notice>
      ) : null}

      {positions.status === "ready" && rows.length === 0 ? (
        <EmptyState
          title="No open positions"
          message="Positions appear here once an order fills. You can practice first with simulated money."
          actionLabel="Open paper trading"
          onAction={() => router.push("/trading/paper")}
        />
      ) : null}

      {rows.length > 0 ? (
        <>
          <Card title="Summary">
            <Figure label="Open positions" value={String(totals.count)} />
            <Figure label="Value at last stored prices" value={money(totals.marketValue)} />
            <Figure
              label="Unrealized gain or loss"
              value={money(totals.unrealizedPL, { signed: true })}
            />
            <Text style={ui.small}>
              Stored prices are not live quotes, so today&apos;s value can differ.
            </Text>
          </Card>
          <SectionTitle>Open positions</SectionTitle>
          {rows.map((position) => (
            <PositionCard
              key={position.id}
              position={position}
              busy={closing === position.id}
              disabled={closing !== null}
              onClose={() => confirmClose(position)}
            />
          ))}
          <ActionButton
            label="Mark all closed"
            variant="danger"
            busy={closing === "all"}
            disabled={closing !== null}
            onPress={() => confirmCloseAll(rows)}
          />
        </>
      ) : null}
    </ScrollView>
  );
}

function PositionCard({
  position,
  busy,
  disabled,
  onClose,
}: {
  position: OwnPosition;
  busy: boolean;
  disabled: boolean;
  onClose: () => void;
}) {
  return (
    <Card>
      <View style={ui.spread}>
        <Text accessibilityRole="header" style={ui.subtitle}>
          {position.symbol}
        </Text>
        <Badge
          label={position.side === "long" ? "Long" : "Short"}
          tint={sideTint(position.side)}
        />
      </View>
      <Figure
        label="Unrealized gain or loss"
        value={`${money(position.unrealizedPL, { signed: true })} (${percentOfRatio(position.unrealizedPLPercent, { signed: true })})`}
      />
      <Figure label="Quantity" value={quantity(position.quantity)} />
      <Figure label="Average entry" value={money(position.avgEntryPrice)} />
      <Figure label="Last stored price" value={money(position.currentPrice)} />
      <Figure label="Value" value={money(position.marketValue)} />
      {isNumber(position.stopLossPrice) ? (
        <Figure label="Stop loss" value={money(position.stopLossPrice)} />
      ) : null}
      {isNumber(position.takeProfitPrice) ? (
        <Figure label="Take profit" value={money(position.takeProfitPrice)} />
      ) : null}
      <View style={ui.row}>
        <ActionButton
          label="Chart"
          accessibilityLabel={`Open the ${position.symbol} chart`}
          variant="plain"
          onPress={() =>
            router.push({ pathname: "/trading/chart", params: { symbol: position.symbol } })
          }
        />
        <ActionButton
          label="Mark closed"
          accessibilityLabel={`Mark ${position.symbol} closed`}
          variant="plain"
          busy={busy}
          disabled={disabled}
          onPress={onClose}
        />
      </View>
    </Card>
  );
}
