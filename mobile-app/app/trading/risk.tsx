/**
 * Risk Management: the kill switch, the server's risk check, exposure from the
 * user's own positions, and their limits.
 *
 * Three things here were untrue. Turning the kill switch on was said to
 * "immediately cancel all orders" and prevent new ones; the order route does
 * neither. A failed load showed the switch as "Inactive". And profit and loss
 * by day and week came from trades held in one server process's memory, so they
 * are not shown.
 */

import React, { useCallback, useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { api } from "../../src/services/api/client";
import {
  refusalMessage,
  tradingApi,
  type RiskMetrics,
  type RiskSettings,
} from "../../src/services/api/trading";
import { useAuthStore } from "../../src/store/authStore";
import { loadOwnPositions, totalsOf } from "../../src/components/trading/ownPositions";
import {
  ActionButton,
  Card,
  ChoiceChip,
  ErrorState,
  Figure,
  LoadingState,
  Notice,
  ui,
} from "../../src/components/trading/TradingUi";
import { useTradingLoad, type TradingLoad } from "../../src/components/trading/useTradingLoad";
import {
  dayAndTime,
  decimal,
  isNumber,
  money,
  percentOfRatio,
  plainWords,
  sentence,
} from "../../src/components/trading/tradingFormat";
import type { OwnPosition } from "../../src/components/trading/ownPositions";

type KillSwitch = RiskMetrics["killSwitch"];

/** A safety control: read it fresh, and never leave a change waiting in an offline queue. */
const FRESH = { enableCache: false };
const NOT_QUEUED = { offlineSupport: false };

const loadMetrics = () => tradingApi.getRiskMetrics(FRESH);
const loadSettings = () => tradingApi.getRiskSettings(FRESH);

export default function RiskScreen() {
  const userId = useAuthStore((state) => state.user?.id);
  const loadPositions = useCallback(() => loadOwnPositions(userId), [userId]);
  const metrics = useTradingLoad(loadMetrics);
  const settings = useTradingLoad(loadSettings);
  const positions = useTradingLoad(loadPositions);
  const [view, setView] = useState<"overview" | "limits">("overview");

  const refreshAll = () =>
    void Promise.all([metrics.refresh(), settings.refresh(), positions.refresh()]);

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={ui.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={metrics.refreshing} onRefresh={refreshAll} />}
    >
      <KillSwitchCard metrics={metrics} />

      <View style={ui.row}>
        <ChoiceChip
          label="Overview"
          selected={view === "overview"}
          onPress={() => setView("overview")}
        />
        <ChoiceChip
          label="My limits"
          selected={view === "limits"}
          onPress={() => setView("limits")}
        />
      </View>

      {view === "overview" ? (
        <>
          <RiskCheckCard metrics={metrics} positions={positions} />
          <ExposureCard positions={positions} />
        </>
      ) : (
        <LimitsCard settings={settings} onSaved={metrics.reload} />
      )}
    </ScrollView>
  );
}

// ============================================================================
// KILL SWITCH
// ============================================================================

function KillSwitchCard({ metrics }: { metrics: TradingLoad<RiskMetrics> }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Known only from a load that worked and was not followed by one that didn't.
  const known =
    metrics.status === "ready" && !metrics.message ? metrics.data?.killSwitch : undefined;
  const active = typeof known?.active === "boolean" ? known.active : null;

  const change = async (turnOn: boolean) => {
    setBusy(true);
    setNotice(null);
    const res = turnOn
      ? await tradingApi.activateKillSwitch("Turned on by you in the app", NOT_QUEUED)
      : await tradingApi.deactivateKillSwitch(NOT_QUEUED);
    // The route answers "success" without checking that its write was saved, so
    // read the switch back before believing it.
    const saved = await api.get<KillSwitch>("/trading/risk?action=killswitch", FRESH);
    const isOn = saved.success ? saved.data?.active : undefined;
    if (isOn !== turnOn) {
      const reason = res.success ? "" : ` ${sentence(refusalMessage(res, "The request failed"))}`;
      setNotice(
        turnOn
          ? `The kill switch may not be on.${reason} Try again, and cancel open orders yourself on the Orders screen.`
          : `The kill switch may still be on.${reason} Try again.`,
      );
    }
    await metrics.reload();
    setBusy(false);
  };

  const confirmOn = () =>
    Alert.alert(
      "Turn on the kill switch?",
      "Fynvita will record a trading halt on your account and the risk check will report trading as blocked. It does not stop new orders, cancel open orders or close positions. Cancel orders on the Orders screen.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Turn on", style: "destructive", onPress: () => void change(true) },
      ],
    );
  const confirmOff = () =>
    Alert.alert("Turn off the kill switch?", "This removes the trading halt from your account.", [
      { text: "Keep it on", style: "cancel" },
      { text: "Turn off", onPress: () => void change(false) },
    ]);

  const status =
    active === null
      ? metrics.status === "loading"
        ? "Checking"
        : "Unknown. We couldn't read it from the server."
      : active
        ? "On. Trading halt recorded."
        : "Off";

  return (
    <Card title="Kill switch">
      <View accessibilityLiveRegion="polite">
        <Figure label="Status" value={status} />
      </View>
      {active && known?.reason ? <Figure label="Reason" value={known.reason} /> : null}
      {active && known?.activatedAt ? (
        <Figure label="Turned on" value={dayAndTime(known.activatedAt)} />
      ) : null}
      <Text style={ui.small}>
        The kill switch records a halt and marks trading as blocked in the risk check. It does not
        stop new orders, cancel open orders or close positions, so don&apos;t rely on it alone.
      </Text>
      {notice ? <Notice alert>{notice}</Notice> : null}
      {/* Turning it on stays possible when its state is unknown. */}
      {active === true ? (
        <ActionButton label="Turn off kill switch" busy={busy} onPress={confirmOff} variant="plain" />
      ) : (
        <ActionButton label="Turn on kill switch" busy={busy} onPress={confirmOn} variant="danger" />
      )}
      <ActionButton
        label="Review open orders"
        variant="plain"
        onPress={() => router.push("/trading/orders")}
      />
    </Card>
  );
}

// ============================================================================
// OVERVIEW
// ============================================================================

function RiskCheckCard({
  metrics,
  positions,
}: {
  metrics: TradingLoad<RiskMetrics>;
  positions: TradingLoad<OwnPosition[]>;
}) {
  if (metrics.status === "loading") return <LoadingState label="Loading the risk check" />;
  if (metrics.status === "error" || !metrics.data) {
    return (
      <ErrorState
        title="We couldn't load the risk check"
        message={metrics.message ?? ""}
        onRetry={metrics.reload}
      />
    );
  }
  const m = metrics.data;
  // The server scores risk over every position in its shared memory. The score
  // describes this user only when it counted as many positions as they hold.
  const isOwn = positions.data !== null && m.openPositions === positions.data.length;
  // The route sends null when no account size is on file: it then can't check
  // drawdown, daily loss or exposure, and "no limit reached" would overstate it.
  const measured = isNumber(m.currentDrawdown);
  const reasons = Array.isArray(m.blockReasons) ? m.blockReasons : [];

  return (
    <Card title="Risk check">
      {metrics.message ? (
        <Notice alert onRetry={metrics.reload}>
          {"We couldn't reload the risk check. These figures may be out of date."}
        </Notice>
      ) : null}
      <Figure
        label="Result"
        value={
          m.canTrade !== true
            ? "Trading blocked"
            : measured
              ? "No limit reached"
              : "Partly checked. No limit reached so far."
        }
      />
      {m.canTrade !== true
        ? (reasons.length ? reasons : ["The server gave no reason."]).map((reason) => (
            <Text key={reason} style={ui.body}>
              {reason}
            </Text>
          ))
        : null}
      {isOwn ? (
        <>
          <Figure
            label="Risk level"
            value={typeof m.riskLevel === "string" ? plainWords(m.riskLevel) : "Not available"}
          />
          <Figure label="Share of limits used (score)" value={decimal(m.riskScore, 0)} />
          <Figure
            label="Portfolio heat (money at risk to stop losses)"
            value={
              m.portfolioHeat === null
                ? "Not measured"
                : `${percentOfRatio(m.portfolioHeat, { digits: 1 })} of ${percentOfRatio(m.maxHeat, { digits: 1 })} allowed`
            }
          />
        </>
      ) : (
        <Text style={ui.body}>
          The risk score and heat are hidden because the server&apos;s count of open positions
          doesn&apos;t match yours.
        </Text>
      )}
      {measured ? (
        <Figure
          label="Drawdown from peak equity"
          value={`${percentOfRatio(m.currentDrawdown, { digits: 1 })} of ${percentOfRatio(m.maxDrawdown, { digits: 1 })} allowed`}
        />
      ) : (
        <Text style={ui.body}>
          No account size is on file, so drawdown, daily loss and exposure limits can&apos;t be
          checked.
        </Text>
      )}
      <Text style={ui.small}>Positions without a stop loss add nothing to heat.</Text>
    </Card>
  );
}

function ExposureCard({ positions }: { positions: TradingLoad<OwnPosition[]> }) {
  if (positions.status === "loading") return <LoadingState label="Loading your exposure" />;
  if (positions.status === "error" || !positions.data) {
    return (
      <ErrorState
        title="We couldn't load your exposure"
        message={positions.message ?? ""}
        onRetry={positions.reload}
      />
    );
  }
  const totals = totalsOf(positions.data);
  return (
    <Card title="Your exposure">
      {totals.count === 0 ? (
        <Text style={ui.body}>You have no open positions, so there is no exposure to show.</Text>
      ) : (
        <>
          <Figure label="Open positions" value={String(totals.count)} />
          <Figure label="Gross (long plus short)" value={money(totals.gross, { digits: 0 })} />
          <Figure label="Net (long minus short)" value={money(totals.net, { digits: 0 })} />
          {totals.largest ? (
            <Figure
              label="Largest position"
              value={`${totals.largest.symbol}, ${percentOfRatio(
                totals.gross > 0 ? Math.abs(totals.largest.marketValue) / totals.gross : null,
                { digits: 0 },
              )} of gross`}
            />
          ) : null}
          <Text style={ui.small}>Worked out from your positions at their last stored prices.</Text>
        </>
      )}
      <ActionButton
        label="View positions"
        variant="plain"
        onPress={() => router.push("/trading/positions")}
      />
    </Card>
  );
}

// ============================================================================
// LIMITS
// ============================================================================

type LimitKey =
  | "maxHeat"
  | "maxPositionSize"
  | "maxDailyLoss"
  | "maxDrawdown"
  | "maxGrossExposure";

/** The ranges the route holds each limit to (src/app/api/trading/risk/route.ts). */
const LIMITS: Record<LimitKey, { label: string; min: number; max: number; percent: boolean }> = {
  maxHeat: { label: "Max portfolio heat", min: 0.01, max: 0.2, percent: true },
  maxPositionSize: { label: "Max position size", min: 0.01, max: 0.5, percent: true },
  maxDailyLoss: { label: "Max daily loss", min: 0.01, max: 0.1, percent: true },
  maxDrawdown: { label: "Max drawdown", min: 0.05, max: 0.25, percent: true },
  // A multiple of account size, not a percentage: 2 means twice the account.
  maxGrossExposure: { label: "Max gross exposure", min: 0.5, max: 4, percent: false },
};
const LIMIT_KEYS = Object.keys(LIMITS) as LimitKey[];

const shown = (key: LimitKey, value: number) =>
  String(Number((LIMITS[key].percent ? value * 100 : value).toFixed(2)));
const unit = (key: LimitKey) => (LIMITS[key].percent ? "%" : " times account size");

function LimitsCard({
  settings,
  onSaved,
}: {
  settings: TradingLoad<RiskSettings>;
  onSaved: () => Promise<void>;
}) {
  if (settings.status === "loading") return <LoadingState label="Loading your limits" />;
  if (settings.status === "error" || !settings.data) {
    return (
      <ErrorState
        title="We couldn't load your limits"
        message={settings.message ?? ""}
        onRetry={settings.reload}
      />
    );
  }
  const current = settings.data;
  return (
    <Card title="My limits">
      <Text style={ui.small}>
        The risk check compares your account with these. If you have never changed them, these are
        the starting values.
      </Text>
      {LIMIT_KEYS.map((key) => (
        <LimitRow
          key={key}
          limit={key}
          value={current[key]}
          onSaved={async () => {
            await Promise.all([settings.reload(), onSaved()]);
          }}
        />
      ))}
    </Card>
  );
}

function LimitRow({
  limit,
  value,
  onSaved,
}: {
  limit: LimitKey;
  value: number;
  onSaved: () => Promise<void>;
}) {
  const { label, min, max, percent } = LIMITS[limit];
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; alert: boolean } | null>(null);
  const range = `${shown(limit, min)} to ${shown(limit, max)}${unit(limit)}`;

  const save = async () => {
    const entered = text?.trim() ? Number(text.trim()) : NaN;
    // Rounded so that 20 / 100 and 0.2 agree at the ends of the range.
    const next = Number((percent ? entered / 100 : entered).toFixed(6));
    if (!isNumber(next) || next < min || next > max) {
      setNotice({ text: `Enter a number from ${range}.`, alert: true });
      return;
    }
    setBusy(true);
    setNotice(null);
    const res = await tradingApi.updateRiskSettings({ [limit]: next }, NOT_QUEUED);
    if (res.success) {
      setText(null);
      setNotice({ text: `${label} saved.`, alert: false });
      await onSaved();
    } else {
      setNotice({
        text: `${label} was not saved. ${refusalMessage(res, "Try again.")}`,
        alert: true,
      });
    }
    setBusy(false);
  };

  return (
    <View style={{ gap: 8 }}>
      <Figure
        label={label}
        value={isNumber(value) ? `${shown(limit, value)}${unit(limit)}` : "Not available"}
      />
      {text === null ? (
        <ActionButton
          label="Change"
          accessibilityLabel={`Change ${label.toLowerCase()}`}
          variant="plain"
          onPress={() => {
            setNotice(null);
            setText(isNumber(value) ? shown(limit, value) : "");
          }}
        />
      ) : (
        <View style={ui.row}>
          <TextInput
            style={ui.input}
            value={text}
            onChangeText={setText}
            keyboardType="decimal-pad"
            autoFocus
            onSubmitEditing={() => void save()}
            accessibilityLabel={label}
            accessibilityHint={`From ${range}`}
          />
          <ActionButton
            label="Save"
            accessibilityLabel={`Save ${label.toLowerCase()}`}
            busy={busy}
            onPress={() => void save()}
          />
          <ActionButton
            label="Cancel"
            accessibilityLabel={`Keep ${label.toLowerCase()} as it is`}
            variant="plain"
            disabled={busy}
            onPress={() => {
              setText(null);
              setNotice(null);
            }}
          />
        </View>
      )}
      {notice ? <Notice alert={notice.alert}>{notice.text}</Notice> : null}
    </View>
  );
}
