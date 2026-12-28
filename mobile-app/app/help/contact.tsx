/**
 * Contact support. There is no ticket endpoint, so this opens the user's own
 * email app with the message filled in and never says it was sent.
 */

import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "../../src/components/Button";
import { Input } from "../../src/components/Input";
import { Chip, Heading, kit } from "../../src/components/ScreenKit";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { SUPPORT_EMAIL } from "../../src/data/help";
import { openExternalUrl } from "../../src/utils/openExternalUrl";

const TOPICS = [
  "General Question",
  "Technical Issue",
  "Billing Question",
  "Dispute Help",
  "Account Access",
  "Feature Request",
  "Other",
] as const;

type Outcome = "opened" | "failed";

export default function ContactScreen() {
  const [topic, setTopic] = useState<string>(TOPICS[0]);
  const [message, setMessage] = useState("");
  const [missing, setMissing] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const writeEmail = async () => {
    const body = message.trim();
    setMissing(!body);
    setOutcome(null);
    if (!body) return;
    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(topic)}&body=${encodeURIComponent(body)}`;
    const opened = await openExternalUrl(url).catch(() => false);
    setOutcome(opened ? "opened" : "failed");
  };

  return (
    <SafeAreaView style={kit.screen} edges={["top"]}>
      <ScreenHeader title="Contact support" />
      <ScrollView
        contentContainerStyle={kit.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={kit.body}>
          Write your message here and send it from your own email app.
        </Text>
        <Heading>Topic</Heading>
        <View style={kit.chips}>
          {TOPICS.map((name) => (
            <Chip
              key={name}
              label={name}
              selected={topic === name}
              onPress={() => setTopic(name)}
            />
          ))}
        </View>
        <Input
          label="Message"
          accessibilityLabel="Message"
          placeholder="What do you need help with?"
          value={message}
          onChangeText={setMessage}
          multiline
          error={missing ? "Write a message first." : undefined}
        />
        <Text style={kit.muted}>
          Leave out card numbers, passwords and your Social Security number.
        </Text>
        <Button title="Open in email app" onPress={() => void writeEmail()} />
        {outcome ? (
          <View style={kit.card} accessibilityLiveRegion="polite">
            <Heading>
              {outcome === "opened"
                ? "Finish in your email app"
                : "Your email app did not open"}
            </Heading>
            <Text style={kit.body} selectable>
              {outcome === "opened"
                ? `We opened your email app with your message ready to send. If it didn't open, email us at ${SUPPORT_EMAIL}.`
                : `Email us at ${SUPPORT_EMAIL}. Your message is still here to copy.`}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
