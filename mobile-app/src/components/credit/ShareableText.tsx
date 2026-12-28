/** A letter or script to read, select and share. Sharing sends nothing itself. */

import React, { useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import { lightTheme as theme } from "../../constants/theme";
import { Button } from "../Button";
import { Note, Section } from "./ScreenKit";

export function ShareableText({
  title,
  text,
}: {
  title: string;
  text: string;
}) {
  const [hasFailed, setHasFailed] = useState(false);
  const share = async () => {
    setHasFailed(false);
    try {
      await Share.share({ title, message: text });
    } catch {
      setHasFailed(true);
    }
  };
  return (
    <Section title={title}>
      <Text selectable style={styles.text}>
        {text}
      </Text>
      <View style={styles.action}>
        <Button title="Share or save" onPress={() => void share()} />
      </View>
      {hasFailed ? (
        <Note>We could not open sharing. Select the text and copy it.</Note>
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 15, lineHeight: 22, color: theme.colors.text },
  action: { marginTop: 16 },
});
