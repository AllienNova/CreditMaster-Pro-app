import React from "react";
import { router } from "expo-router";
import type { CreditScore } from "../../services/api/types";
import { bureauName, formatDate, LinkRow, Section } from "./ScreenKit";

export function BureauScores({ scores }: { scores: readonly CreditScore[] }) {
  return (
    <Section title="Your scores">
      {scores.map((score) => {
        const name = bureauName(score.bureau);
        const date = formatDate(score.date);
        const detail = date ? `As of ${date}` : "Date not recorded";
        return (
          <LinkRow
            key={score.bureau}
            title={name}
            detail={detail}
            meta={String(score.score)}
            accessibilityLabel={`${name}, ${score.score}. ${detail}`}
            onPress={() =>
              router.push(`/credit/score-detail?bureau=${score.bureau}`)
            }
          />
        );
      })}
    </Section>
  );
}
