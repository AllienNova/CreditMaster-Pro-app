/**
 * Help from the profile: common questions and the support address.
 *
 * The answers match the website's (../src/app/help/faqs.ts). There is no chat,
 * phone line or video channel, so none is offered.
 */

import React, { useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { lightTheme as theme } from "../../src/constants/theme";
import { Button } from "../../src/components/Button";
import { Card } from "../../src/components/Card";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { openExternalUrl } from "../../src/utils/openExternalUrl";

/** The address the website's contact page gives. */
const SUPPORT_EMAIL = "support@fynvita.com";

const FAQ_ITEMS = [
  {
    question: "How do I dispute something on my credit report?",
    answer:
      "Get your reports, free at annualcreditreport.com, and look for anything wrong or not yours. Open Disputes, start a new one and describe the item. You get a draft letter to check and edit. You send it to the credit bureau yourself.",
  },
  {
    question: "How long does a dispute take?",
    answer:
      "Credit bureaus generally have 30 days, sometimes 45, to investigate. Outcomes vary. Accurate, current information can't be removed, and we can't promise any change to your score.",
  },
  {
    question: "Can Fynvita show my credit score?",
    answer:
      "Not yet. Fynvita cannot get scores or reports from Experian, Equifax or TransUnion.",
  },
  {
    question: "Can I cancel my subscription?",
    answer:
      "Yes. Go to Settings, then Billing & Subscription. You keep access until the end of your billing period.",
  },
  {
    question: "How do I export or delete my data?",
    answer: "Go to Settings, then Privacy & Security.",
  },
];

export default function ProfileHelpScreen() {
  const [open, setOpen] = useState<string | null>(null);

  const emailSupport = () => {
    openExternalUrl(`mailto:${SUPPORT_EMAIL}`).catch(() =>
      Alert.alert("Could not open your email app", `Write to ${SUPPORT_EMAIL}`),
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title="Help" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.section}>
          Common questions
        </Text>
        <Card>
          {FAQ_ITEMS.map(({ question, answer }) => {
            const expanded = open === question;
            return (
              <View key={question}>
                <TouchableOpacity
                  style={styles.question}
                  onPress={() => setOpen(expanded ? null : question)}
                  accessibilityRole="button"
                  accessibilityLabel={question}
                  accessibilityState={{ expanded }}
                >
                  <Text style={styles.questionText}>{question}</Text>
                  <Ionicons
                    name={expanded ? "chevron-up" : "chevron-down"}
                    size={18}
                    color={theme.colors.textSecondary}
                  />
                </TouchableOpacity>
                {expanded ? <Text style={styles.answer}>{answer}</Text> : null}
              </View>
            );
          })}
        </Card>

        <Text accessibilityRole="header" style={styles.section}>
          Contact support
        </Text>
        <Card>
          <Text style={styles.answer}>
            Write to {SUPPORT_EMAIL}. Please do not send your Social Security
            number, card details or password.
          </Text>
          <Button
            title="Email support"
            accessibilityHint="Opens your email app"
            onPress={emailSupport}
          />
        </Card>
        <Button
          title="Open the Help Center"
          variant="outline"
          onPress={() => router.push("/help")}
          style={{ marginTop: theme.spacing.lg }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, paddingBottom: 40 },
  section: {
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.text,
    marginTop: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  question: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    paddingVertical: 8,
  },
  questionText: {
    flex: 1,
    fontSize: 15,
    fontWeight: "500",
    color: theme.colors.text,
    marginRight: 12,
  },
  answer: {
    fontSize: 14,
    lineHeight: 21,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
  },
});
