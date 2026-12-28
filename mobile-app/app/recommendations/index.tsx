/**
 * Steps for building credit, from GET /api/credit-builder/recommendations.
 *
 * Everyone gets the same steps. The server knows nothing about this member's
 * credit when it answers, so the screen does not call them personal.
 */
import React, { useCallback, useEffect, useState } from "react";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import {
  Action,
  Body,
  Chips,
  Heading,
  LinkRow,
  LoadError,
  Loading,
  Page,
  Panel,
} from "../../src/components/marketplace/ui";
import {
  creditBuilderRecommendationsApi,
  type CreditBuilderAction,
} from "../../src/services/api/credit";

const CATEGORY_LABELS: Record<string, string> = {
  payment: "Payments",
  utilization: "Utilization",
  age: "Account age",
  mix: "Credit mix",
};

const labelFor = (category: string) => CATEGORY_LABELS[category] ?? category;

export default function RecommendationsScreen() {
  const [steps, setSteps] = useState<CreditBuilderAction[]>([]);
  const [status, setStatus] = useState<"loading" | "failed" | "ready">(
    "loading",
  );
  const [selected, setSelected] = useState("all");

  const load = useCallback(async () => {
    setStatus("loading");
    const res = await creditBuilderRecommendationsApi
      .getAll()
      .catch(() => null);
    if (!res?.success || !Array.isArray(res.data?.recommendations)) {
      setStatus("failed");
      return;
    }
    setSteps(res.data.recommendations);
    // A category that is gone after a refresh would leave an empty list.
    setSelected("all");
    setStatus("ready");
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const categories = [...new Set(steps.map((step) => step.category))];
  const shown =
    selected === "all"
      ? steps
      : steps.filter((step) => step.category === selected);

  return (
    <Page header={<ScreenHeader title="For You" />}>
      <Body>
        General steps for building credit. They are the same for everyone, and
        we cannot say how much any of them would change your credit score.
      </Body>

      {status === "loading" ? (
        <Loading label="Loading your recommendations" />
      ) : status === "failed" ? (
        <LoadError
          message="We could not load your recommendations."
          onRetry={() => void load()}
        />
      ) : steps.length === 0 ? (
        <Panel title="No recommendations yet">
          <Body>There are no steps to show for you right now.</Body>
        </Panel>
      ) : (
        <>
          <Chips
            label="Filter by topic"
            options={[
              { id: "all", label: "All" },
              ...categories.map((id) => ({ id, label: labelFor(id) })),
            ]}
            selected={selected}
            onSelect={setSelected}
          />
          {shown.map((step) => (
            <Panel key={step.id} title={step.title}>
              <Body>{step.description}</Body>
              <Body>Topic: {labelFor(step.category)}</Body>
            </Panel>
          ))}
          <Action
            label="Refresh"
            icon="refresh"
            quiet
            onPress={() => void load()}
          />
        </>
      )}

      <Heading>Explore more</Heading>
      <LinkRow
        icon="card"
        title="Credit Cards"
        subtitle="What to compare before you apply"
        href="/recommendations/credit-cards"
      />
      <LinkRow
        icon="cash"
        title="Loans"
        subtitle="Tools for judging a loan offer"
        href="/recommendations/loans"
      />
      <LinkRow
        icon="bulb"
        title="Insights"
        subtitle="What your spending and goals show"
        href="/recommendations/insights"
      />
    </Page>
  );
}
