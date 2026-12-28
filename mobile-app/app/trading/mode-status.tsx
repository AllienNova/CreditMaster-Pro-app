/**
 * Trading Mode: the mode the server has this user in, what the next one needs,
 * and what the current one allows.
 *
 * Both requests used to go out without the user's credentials, so the screen
 * could only fail. The button that moved up a mode failed the same way. It was
 * removed rather than repaired: the next mode allows live orders, and turning
 * that on from the app is the owner's decision.
 */

import React from "react";
import { RefreshControl, ScrollView, Text } from "react-native";
import { api } from "../../src/services/api/client";
import type { ApiResponse } from "../../src/services/api/types";
import {
  Card,
  ErrorState,
  Figure,
  LoadingState,
  Notice,
  ui,
} from "../../src/components/trading/TradingUi";
import { useTradingLoad, type TradingLoad } from "../../src/components/trading/useTradingLoad";
import { day, plainWords, quantity } from "../../src/components/trading/tradingFormat";

/** Mirrors src/lib/trading/modes/mode-types.ts on the server. */
interface Requirement {
  current: number | boolean;
  required: number | boolean;
  met: boolean;
}

interface ModeStatus {
  currentMode: string;
  modeStartDate: string;
  graduationProgress: {
    nextMode: string | null;
    criteria: Record<string, Requirement>;
    allCriteriaMet: boolean;
    summary: string;
  };
}

interface ModePermissions {
  canViewSignals: boolean;
  canPaperTrade: boolean;
  canPlaceLiveOrders: boolean;
  requiresConfirmation: boolean;
  canAutoExecute: boolean;
}

const REQUIREMENTS: Record<string, string> = {
  paperTrades: "Paper trades completed",
  liveTrades: "Live trades completed",
  daysActive: "Days in this mode",
  profitable: "Profitable in this mode",
  userOptIn: "You have opted in",
};

const PERMISSIONS: Record<keyof ModePermissions, string> = {
  canViewSignals: "View trading signals",
  canPaperTrade: "Paper trade",
  canPlaceLiveOrders: "Place live orders",
  requiresConfirmation: "Each order needs your confirmation",
  canAutoExecute: "Trades can run automatically",
};

const UNREADABLE = "Your trading mode came back in a form this app can't read.";

async function loadStatus(): Promise<ApiResponse<ModeStatus>> {
  const res = await api.get<ModeStatus>("/trading/modes");
  return res.success && (!res.data?.currentMode || !res.data.graduationProgress?.criteria)
    ? { success: false, message: UNREADABLE }
    : res;
}
const loadPermissions = () => api.get<ModePermissions>("/trading/modes/permissions");

export default function ModeStatusScreen() {
  const status = useTradingLoad(loadStatus);
  const permissions = useTradingLoad(loadPermissions);

  const refresh = () => void Promise.all([status.refresh(), permissions.refresh()]);

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={ui.content}
      refreshControl={<RefreshControl refreshing={status.refreshing} onRefresh={refresh} />}
    >
      {status.status === "loading" ? <LoadingState label="Loading your trading mode" /> : null}
      {status.status === "error" ? (
        <ErrorState
          title="We couldn't load your trading mode"
          message={status.message ?? ""}
          onRetry={status.reload}
        />
      ) : null}
      {status.data ? (
        <>
          {status.message ? (
            <Notice alert onRetry={status.reload}>
              {"We couldn't reload your trading mode. This may be out of date."}
            </Notice>
          ) : null}
          <Card title="Current mode">
            <Text style={ui.big}>{plainWords(status.data.currentMode)}</Text>
            <Text style={ui.body}>Since {day(status.data.modeStartDate)}</Text>
          </Card>
          <NextModeCard status={status.data} />
        </>
      ) : null}
      <PermissionsCard permissions={permissions} />
    </ScrollView>
  );
}

function NextModeCard({ status }: { status: ModeStatus }) {
  const { nextMode, criteria, allCriteriaMet, summary } = status.graduationProgress;

  if (!nextMode) {
    return (
      <Card title="Next mode">
        <Text style={ui.body}>{summary}</Text>
      </Card>
    );
  }
  return (
    <Card title={`Requirements for ${plainWords(nextMode)} mode`}>
      {Object.entries(criteria).map(([key, requirement]) => (
        <Figure
          key={key}
          label={REQUIREMENTS[key] ?? plainWords(key)}
          value={`${progressOf(requirement)}${requirement.met ? "Met" : "Not met"}`}
        />
      ))}
      <Text style={ui.body}>
        {allCriteriaMet === true ? "All requirements are met." : "Requirements not met yet."}
      </Text>
      <Text style={ui.small}>You can&apos;t change your trading mode in this app.</Text>
    </Card>
  );
}

/** "12 of 30. " for a count, nothing for a yes or no. */
function progressOf({ current, required }: Requirement): string {
  return typeof current === "number" && typeof required === "number"
    ? `${quantity(current)} of ${quantity(required)}. `
    : "";
}

function PermissionsCard({ permissions }: { permissions: TradingLoad<ModePermissions> }) {
  if (permissions.status === "loading") return <LoadingState label="Loading permissions" />;
  if (permissions.status === "error" || !permissions.data) {
    return (
      <ErrorState
        title="We couldn't load what this mode allows"
        message={permissions.message ?? ""}
        onRetry={permissions.reload}
      />
    );
  }
  const allowed = permissions.data;
  return (
    <Card title="What this mode allows">
      {(Object.keys(PERMISSIONS) as (keyof ModePermissions)[]).map((key) => (
        <Figure
          key={key}
          label={PERMISSIONS[key]}
          value={typeof allowed[key] === "boolean" ? (allowed[key] ? "Yes" : "No") : "Not available"}
        />
      ))}
    </Card>
  );
}
