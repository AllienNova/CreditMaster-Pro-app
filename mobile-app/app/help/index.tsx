/** Help home. Support is by email only: there is no phone line or live chat. */

import React from "react";
import { ScrollView, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import {
  kit,
  LinkRow,
  type IconName,
} from "../../src/components/ScreenKit";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { SUPPORT_EMAIL } from "../../src/data/help";

const LINKS: { icon: IconName; title: string; subtitle: string; to: Href }[] = [
  {
    icon: "help-circle-outline",
    title: "FAQ",
    subtitle: "Answers to common questions",
    to: "/help/faq",
  },
  {
    icon: "book-outline",
    title: "Guides",
    subtitle: "Credit scores and disputes, explained",
    to: "/help/guides",
  },
  {
    icon: "mail-outline",
    title: "Contact support",
    subtitle: `Email ${SUPPORT_EMAIL}`,
    to: "/help/contact",
  },
  {
    icon: "chatbox-outline",
    title: "AI assistant",
    subtitle: "General money questions, answered by AI and not by our team",
    to: "/financial-intelligence/chat",
  },
];

export default function HelpScreen() {
  const router = useRouter();
  return (
    <SafeAreaView style={kit.screen} edges={["top"]}>
      <ScreenHeader title="Help" />
      <ScrollView contentContainerStyle={kit.content}>
        <Text style={kit.body}>
          Find an answer here, or email us if you cannot.
        </Text>
        {LINKS.map(({ to, ...link }) => (
          <LinkRow key={link.title} {...link} onPress={() => router.push(to)} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
