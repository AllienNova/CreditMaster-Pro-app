/** The guides that exist, each one written out in full. */

import React from "react";
import { ScrollView, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { kit, LinkRow } from "../../src/components/ScreenKit";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { GUIDES } from "../../src/data/help";

export default function GuidesScreen() {
  const router = useRouter();
  return (
    <SafeAreaView style={kit.screen} edges={["top"]}>
      <ScreenHeader title="Guides" />
      <ScrollView contentContainerStyle={kit.content}>
        <Text style={kit.muted}>
          Short guides based on official consumer information.
        </Text>
        {GUIDES.map(({ id, title, summary }) => (
          <LinkRow
            key={id}
            icon="book-outline"
            title={title}
            subtitle={summary}
            onPress={() => router.push(`/help/guide-detail?id=${id}`)}
          />
        ))}
        <LinkRow
          icon="help-circle-outline"
          title="Frequently asked questions"
          onPress={() => router.push("/help/faq")}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
