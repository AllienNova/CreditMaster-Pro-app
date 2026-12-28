/**
 * Frequently asked questions: search, topic filter and expandable answers.
 */

import React, { useState } from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Input } from "../../src/components/Input";
import {
  Chip,
  EmptyNote,
  kit,
} from "../../src/components/ScreenKit";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { lightTheme as theme } from "../../src/constants/theme";
import { FAQ_TOPICS, searchFaqs, type Faq } from "../../src/data/help";

function FaqRow({
  faq,
  open,
  onToggle,
}: {
  faq: Faq;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <View style={kit.card}>
      <TouchableOpacity
        style={[kit.row, { minHeight: 44 }]}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={faq.question}
        accessibilityState={{ expanded: open }}
      >
        <Text style={kit.strong}>{faq.question}</Text>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={20}
          color={theme.colors.textSecondary}
        />
      </TouchableOpacity>
      {open ? <Text style={kit.body}>{faq.answer}</Text> : null}
    </View>
  );
}

export default function FAQScreen() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState<Faq["category"] | null>(null);
  const [openQuestion, setOpenQuestion] = useState<string | null>(null);

  const matches = searchFaqs(query).filter(
    ({ category }) => topic === null || category === topic,
  );

  return (
    <SafeAreaView style={kit.screen} edges={["top"]}>
      <ScreenHeader title="FAQ" />
      <ScrollView
        contentContainerStyle={kit.content}
        keyboardShouldPersistTaps="handled"
      >
        <Input
          placeholder="Search questions"
          accessibilityLabel="Search questions"
          value={query}
          onChangeText={setQuery}
        />
        <View style={kit.chips}>
          <Chip
            label="All"
            selected={topic === null}
            onPress={() => setTopic(null)}
          />
          {FAQ_TOPICS.map(({ id, label }) => (
            <Chip
              key={id}
              label={label}
              selected={topic === id}
              onPress={() => setTopic(id)}
            />
          ))}
        </View>
        {matches.map((faq) => (
          <FaqRow
            key={faq.question}
            faq={faq}
            open={openQuestion === faq.question}
            onToggle={() =>
              setOpenQuestion((current) =>
                current === faq.question ? null : faq.question,
              )
            }
          />
        ))}
        {matches.length === 0 ? (
          <EmptyNote
            title="No answer matches that."
            actionTitle="Ask us directly"
            onAction={() => router.push("/help/contact")}
          />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
