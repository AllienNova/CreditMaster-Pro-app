/**
 * Ranked instruments from the server's selection engine, read only.
 *
 * Without data it says so. It used to fall back to fifteen instruments with
 * Math.random() scores and invented "Agent Thoughts". The controls are gone
 * too: tier and auto-rotate changed nothing outside this phone, and the size,
 * add and remove controls changed one list that every user of the server
 * shares, while looking like a personal setting.
 */

import React, { useState } from "react";
import { Text, View } from "react-native";
import type { AssetClass, RankedInstrument } from "../../hooks/useISE";
import { ActionButton, Badge, Card, ChoiceChip, EmptyState, Figure, ui } from "./TradingUi";
import { dayAndTime, percentOfRatio, plainWords } from "./tradingFormat";

export interface RadarChange {
  id: string;
  message: string;
  timestamp: string | number;
}

export interface OpportunityRadarProps {
  rankings: RankedInstrument[];
  changes?: RadarChange[];
  onSymbolPress?: (symbol: string) => void;
}

const ASSET_CLASSES: AssetClass[] = ["stocks", "crypto", "forex", "futures", "options"];

export function OpportunityRadar({ rankings, changes = [], onSymbolPress }: OpportunityRadarProps) {
  const [assetClass, setAssetClass] = useState<AssetClass | "all">("all");

  if (rankings.length === 0) {
    return (
      <EmptyState
        title="No ranked instruments"
        message="The selection engine has not ranked anything yet."
      />
    );
  }
  const shown = rankings.filter((row) => assetClass === "all" || row.assetClass === assetClass);

  return (
    <>
      <Text style={ui.body}>
        Scores compare instruments on liquidity, how well they fit the trendline rules, and past
        results of those rules. They are not a forecast or a recommendation.
      </Text>
      <View style={ui.row}>
        {(["all", ...ASSET_CLASSES] as const).map((option) => (
          <ChoiceChip
            key={option}
            label={plainWords(option)}
            accessibilityLabel={`Show ${option}`}
            selected={assetClass === option}
            onPress={() => setAssetClass(option)}
          />
        ))}
      </View>
      {shown.length === 0 ? (
        <EmptyState title={`No ${assetClass} ranked`} message="Choose another group above." />
      ) : null}
      {shown.map((row) => (
        <InstrumentCard key={row.symbol} row={row} onSymbolPress={onSymbolPress} />
      ))}
      {changes.length > 0 ? (
        <Card title="Recent changes">
          {changes.map((change) => (
            <Figure key={change.id} label={dayAndTime(change.timestamp)} value={change.message} />
          ))}
        </Card>
      ) : null}
    </>
  );
}

function InstrumentCard({
  row,
  onSymbolPress,
}: {
  row: RankedInstrument;
  onSymbolPress?: (symbol: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const score = (value: number) => percentOfRatio(value, { digits: 0 });
  return (
    <Card>
      <View style={ui.spread}>
        <Text accessibilityRole="header" style={ui.subtitle}>
          {`${row.rank}. ${row.symbol}`}
        </Text>
        <View style={ui.row}>
          {row.isActive ? <Badge label="Watched by the engine" /> : null}
          {row.inCooldown ? <Badge label="On hold" /> : null}
        </View>
      </View>
      <Figure label="Overall score" value={score(row.score)} />
      <Figure label="Price pattern" value={plainWords(row.regime)} />
      {open ? (
        <>
          <Figure label="Liquidity" value={score(row.scoreBreakdown.liquidity)} />
          <Figure label="Fit with trendline rules" value={score(row.scoreBreakdown.pcttFitness)} />
          <Figure label="Current setup" value={score(row.scoreBreakdown.opportunity)} />
          <Figure label="Past results" value={score(row.scoreBreakdown.realizedEdge)} />
          <Text style={ui.small}>
            Past results count as 50% for an instrument with no track record.
          </Text>
          <Figure label="Trendline rules met" value={row.isPCTTReady ? "Yes" : "No"} />
        </>
      ) : null}
      <View style={ui.row}>
        <ActionButton
          label={open ? "Hide scores" : "Show scores"}
          accessibilityLabel={`${open ? "Hide" : "Show"} ${row.symbol} scores`}
          expanded={open}
          variant="plain"
          onPress={() => setOpen((value) => !value)}
        />
        {onSymbolPress ? (
          <ActionButton
            label="Open chart"
            accessibilityLabel={`Open ${row.symbol} chart`}
            variant="plain"
            onPress={() => onSymbolPress(row.symbol)}
          />
        ) : null}
      </View>
    </Card>
  );
}

export default OpportunityRadar;
