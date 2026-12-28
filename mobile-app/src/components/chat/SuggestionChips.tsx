/** Questions the user can send with one tap. */

import React from "react";
import { View } from "react-native";
import { Chip, kit } from "../ScreenKit";

interface SuggestionChipsProps {
  suggestions: readonly string[];
  onChoose: (question: string) => void;
}

export function SuggestionChips({
  suggestions,
  onChoose,
}: SuggestionChipsProps) {
  return (
    <View style={kit.chips}>
      {suggestions.map((question) => (
        <Chip
          key={question}
          label={question}
          selected={false}
          onPress={() => onChoose(question)}
        />
      ))}
    </View>
  );
}
