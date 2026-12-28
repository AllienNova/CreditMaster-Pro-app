/**
 * Community challenges, from GET /api/gamification/challenges. Joining goes
 * through POST /api/gamification/challenges/[id]/join.
 *
 * There is no waitlist and no discussion board. No member count or story may be
 * shown unless the server sent it.
 */
import React, { useCallback, useEffect, useState } from "react";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import {
  Action,
  Body,
  Fact,
  LoadError,
  Loading,
  Page,
  Panel,
  Problem,
} from "../../src/components/marketplace/ui";
import marketplaceApi, {
  type Challenge,
} from "../../src/services/api/marketplace";

const TYPE_LABELS: Record<string, string> = {
  savings: "Savings",
  no_spend: "No-spend",
  debt_payoff: "Debt payoff",
  credit_improvement: "Credit improvement",
  investment: "Investment",
};

function dateText(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      });
}

function goalText({ goalValue, goalUnit }: Challenge): string | null {
  if (typeof goalValue !== "number") return null;
  return [goalValue.toLocaleString("en-US"), goalUnit]
    .filter(Boolean)
    .join(" ");
}

export default function CommunityScreen() {
  const [challenges, setChallenges] = useState<Challenge[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [joining, setJoining] = useState<string | null>(null);
  const [joinProblem, setJoinProblem] = useState<{
    id: string;
    message: string;
  } | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    const res = await marketplaceApi.getChallenges().catch(() => null);
    if (res?.success && res.data) setChallenges(res.data);
    else setFailed(true);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const join = async (id: string) => {
    setJoining(id);
    setJoinProblem(null);
    const res = await marketplaceApi.joinChallenge(id).catch(() => null);
    if (res?.success) {
      // The server took it. Say so now, even if the re-read below fails.
      setChallenges(
        (rows) =>
          rows?.map((row) =>
            row.id === id ? { ...row, userJoined: true } : row,
          ) ?? null,
      );
      const fresh = await marketplaceApi.getChallenges().catch(() => null);
      if (fresh?.success && fresh.data) setChallenges(fresh.data);
    } else {
      // A 4xx reason is about this member: already joined, closed or full.
      const known = /^HTTP_4(04|09)$/.test(res?.error?.code ?? "");
      setJoinProblem({
        id,
        message:
          (known && res?.error?.message) ||
          "We could not join you to that challenge.",
      });
    }
    setJoining(null);
  };

  return (
    <Page header={<ScreenHeader title="Community" />}>
      <Body>Challenges you can take on alongside other members.</Body>

      {failed ? (
        <LoadError
          message="We could not load the challenges."
          onRetry={() => void load()}
        />
      ) : challenges === null ? (
        <Loading label="Loading challenges" />
      ) : challenges.length === 0 ? (
        <Panel title="No challenges are running right now">
          <Body>When one opens it appears here.</Body>
        </Panel>
      ) : (
        challenges.map((challenge) => {
          const goal = goalText(challenge);
          const ends = dateText(challenge.endDate);
          return (
            <Panel key={challenge.id} title={challenge.name}>
              <Body>{challenge.description}</Body>
              <Fact
                label="Type"
                value={TYPE_LABELS[challenge.type] ?? challenge.type}
              />
              {goal ? <Fact label="Goal" value={goal} /> : null}
              {typeof challenge.participants === "number" ? (
                <Fact
                  label="Taking part"
                  value={challenge.participants.toLocaleString("en-US")}
                />
              ) : null}
              {challenge.xpReward ? (
                <Fact label="XP" value={String(challenge.xpReward)} />
              ) : null}
              {ends ? <Fact label="Ends" value={ends} /> : null}
              {challenge.userJoined ? (
                <Body>
                  {typeof challenge.userProgress === "number"
                    ? `You have joined. ${challenge.userProgress.toLocaleString("en-US")} so far.`
                    : "You have joined."}
                </Body>
              ) : (
                <Action
                  label={joining === challenge.id ? "Joining" : "Join challenge"}
                  accessibilityLabel={`Join challenge: ${challenge.name}`}
                  busy={joining === challenge.id}
                  disabled={joining !== null}
                  onPress={() => void join(challenge.id)}
                />
              )}
              {joinProblem?.id === challenge.id ? (
                <Problem>{joinProblem.message}</Problem>
              ) : null}
            </Panel>
          );
        })
      )}

      <Panel title="Discussions and member stories">
        <Body>
          There is no discussion board yet, and no member stories are published.
        </Body>
      </Panel>
    </Page>
  );
}
