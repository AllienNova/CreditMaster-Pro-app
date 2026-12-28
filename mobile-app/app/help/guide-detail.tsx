/** One guide, with the official pages it is based on. */

import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  EmptyNote,
  Heading,
  kit,
  LinkRow,
} from "../../src/components/ScreenKit";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { GUIDES } from "../../src/data/help";
import { openExternalUrl } from "../../src/utils/openExternalUrl";

export default function GuideDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [linkProblem, setLinkProblem] = useState<string | null>(null);
  const guide = GUIDES.find((entry) => entry.id === id);

  if (!guide) {
    return (
      <SafeAreaView style={kit.screen} edges={["top"]}>
        <ScreenHeader title="Guide" />
        <EmptyNote
          title="We could not find that guide."
          actionTitle="See all guides"
          onAction={() => router.replace("/help/guides")}
        />
      </SafeAreaView>
    );
  }

  const openSource = async (url: string) => {
    setLinkProblem(null);
    const opened = await openExternalUrl(url).catch(() => false);
    if (!opened) setLinkProblem(`The page did not open. Its address is ${url}`);
  };

  return (
    <SafeAreaView style={kit.screen} edges={["top"]}>
      <ScreenHeader title={guide.title} />
      <ScrollView contentContainerStyle={kit.content}>
        {guide.sections.map(({ heading, points }) => (
          <View key={heading} style={kit.card}>
            <Heading>{heading}</Heading>
            {points.map((point) => (
              <Text key={point} style={kit.body}>
                {point}
              </Text>
            ))}
          </View>
        ))}
        <Heading>Sources</Heading>
        {guide.sources.map(({ name, url }) => (
          <LinkRow
            key={url}
            icon="open-outline"
            title={name}
            subtitle="Opens in your browser"
            onPress={() => void openSource(url)}
          />
        ))}
        {linkProblem ? (
          <Text
            style={kit.body}
            selectable
            accessibilityRole="alert"
            accessibilityLiveRegion="assertive"
          >
            {linkProblem}
          </Text>
        ) : null}
        <Text style={kit.muted}>
          This guide is general education, not legal or financial advice.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
