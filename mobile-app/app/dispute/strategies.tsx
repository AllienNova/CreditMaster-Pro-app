/** Dispute strategies, as the server lists them. */

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { Button } from "../../src/components/Button";
import {
  Body,
  BulletList,
  ChoiceGroup,
  ErrorPanel,
  Fact,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import { readableType } from "../../src/components/disputes/disputeLabels";
import { disputeResourcesApi } from "../../src/services/api/disputes";
import type { DisputeStrategy } from "../../src/services/api/types";
import { toArray } from "../../src/store/toArray";

const DIFFICULTIES = [
  { value: "all", label: "All" },
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
  { value: "expert", label: "Expert" },
] as const;

type Difficulty = (typeof DIFFICULTIES)[number]["value"];

const COULD_NOT_LOAD = "We could not load dispute strategies.";

function StrategyCard({ strategy }: { strategy: DisputeStrategy }) {
  const router = useRouter();
  return (
    <Section title={strategy.name}>
      <Body>{strategy.description}</Body>
      <Fact label="Difficulty" value={readableType(strategy.difficulty)} />
      <Fact label="Risk" value={readableType(strategy.riskLevel)} />
      <Fact label="Time to allow" value={strategy.timeline} />
      {strategy.steps.length > 0 ? (
        <BulletList
          items={strategy.steps.map(
            (step) => `${step.title}: ${step.description}`,
          )}
        />
      ) : null}
      <Button
        title="Use this strategy"
        accessibilityLabel={`Use ${strategy.name}`}
        variant="outline"
        onPress={() =>
          router.push({
            pathname: "/dispute/use-strategy",
            params: { strategyId: strategy.id, strategyName: strategy.name },
          })
        }
      />
    </Section>
  );
}

export default function StrategiesScreen() {
  const [strategies, setStrategies] = useState<DisputeStrategy[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>("all");

  const load = useCallback(async () => {
    setHasFailed(false);
    setStrategies(null);
    try {
      const response = await disputeResourcesApi.getStrategies();
      if (response.success && response.data?.strategies) {
        setStrategies(toArray<DisputeStrategy>(response.data.strategies));
        return;
      }
    } catch {
      // Reported below, with every other way of not getting the list.
    }
    setHasFailed(true);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = (strategies ?? []).filter(
    (strategy) => difficulty === "all" || strategy.difficulty === difficulty,
  );

  return (
    <Screen header={<ScreenHeader title="Dispute strategies" />}>
      <Body>
        Each one writes a letter for a particular situation. We cannot say how
        likely any of them is to work for you.
      </Body>
      {hasFailed ? (
        <ErrorPanel message={COULD_NOT_LOAD} onRetry={() => void load()} />
      ) : null}
      {!hasFailed && !strategies ? (
        <LoadingPanel message="Loading strategies..." />
      ) : null}
      {strategies ? (
        <>
          <ChoiceGroup
            label="Difficulty"
            options={DIFFICULTIES}
            value={difficulty}
            onChange={setDifficulty}
          />
          {shown.length === 0 ? <Note>No strategies match this.</Note> : null}
          {shown.map((strategy) => (
            <StrategyCard key={strategy.id} strategy={strategy} />
          ))}
        </>
      ) : null}
    </Screen>
  );
}
