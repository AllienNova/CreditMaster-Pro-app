/** Template dispute letters, as the server lists them. */

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";
import {
  Body,
  ChoiceGroup,
  ErrorPanel,
  Field,
  LinkRow,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import { disputeResourcesApi } from "../../src/services/api/disputes";
import type {
  DisputeTemplate,
  DisputeTemplateCategory,
} from "../../src/services/api/types";
import { toArray } from "../../src/store/toArray";

const ALL = "all";
const COULD_NOT_LOAD = "We could not load dispute templates.";

interface Catalogue {
  templates: DisputeTemplate[];
  categories: DisputeTemplateCategory[];
}

function matches(
  template: DisputeTemplate,
  category: string,
  search: string,
): boolean {
  const term = search.trim().toLowerCase();
  return (
    (category === ALL || template.category.id === category) &&
    (template.name.toLowerCase().includes(term) ||
      template.scenario.toLowerCase().includes(term))
  );
}

function describe(template: DisputeTemplate): string {
  const count = template.requiredDocuments.length;
  const documents = `${count} ${count === 1 ? "document" : "documents"} to include`;
  return [
    template.scenario,
    template.whenToUse[0],
    count > 0 ? documents : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export default function TemplatesScreen() {
  const router = useRouter();
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [category, setCategory] = useState(ALL);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setHasFailed(false);
    setCatalogue(null);
    try {
      const response = await disputeResourcesApi.getTemplates();
      if (response.success && response.data?.templates) {
        setCatalogue({
          templates: toArray(response.data.templates),
          categories: toArray(response.data.categories),
        });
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

  const shown = (catalogue?.templates ?? []).filter((template) =>
    matches(template, category, search),
  );

  return (
    <Screen header={<ScreenHeader title="Letter templates" />}>
      <Body>
        Pick the one that matches the mistake. Writing a letter from a template
        uses no credits, and you mail it yourself.
      </Body>
      {hasFailed ? (
        <ErrorPanel message={COULD_NOT_LOAD} onRetry={() => void load()} />
      ) : null}
      {!hasFailed && !catalogue ? (
        <LoadingPanel message="Loading templates..." />
      ) : null}
      {catalogue ? (
        <>
          <Field
            label="Search templates"
            value={search}
            onChangeText={setSearch}
          />
          <ChoiceGroup
            label="Kind of mistake"
            options={[
              { value: ALL, label: "All templates" },
              ...catalogue.categories.map(({ id, name }) => ({
                value: id,
                label: name,
              })),
            ]}
            value={category}
            onChange={setCategory}
          />
          <Section
            title={`${shown.length} ${shown.length === 1 ? "template" : "templates"} found`}
          >
            {shown.length === 0 ? <Note>No templates match this.</Note> : null}
            {shown.map((template) => (
              <LinkRow
                key={template.id}
                title={template.name}
                detail={describe(template)}
                onPress={() =>
                  router.push({
                    pathname: "/dispute/use-template",
                    params: {
                      templateId: template.id,
                      templateName: template.name,
                    },
                  })
                }
              />
            ))}
          </Section>
        </>
      ) : null}
    </Screen>
  );
}
