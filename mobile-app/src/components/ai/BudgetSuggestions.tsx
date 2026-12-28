import React, { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import {
  coachSuggestionsApi,
  type BudgetSuggestion,
} from "../../services/api/coachSuggestions";
import { formatCategory, formatDollars } from "../../utils/coachMath";
import { ErrorState, Heading, kit, LoadingState } from "../ScreenKit";

/** `refreshKey` changes when the reader pulls to refresh the screen. */
export function BudgetSuggestions({ refreshKey }: { refreshKey: number }) {
  const [items, setItems] = useState<BudgetSuggestion[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const res = await coachSuggestionsApi.getBudgetSuggestions();
    if (res.success && res.data) setItems(res.data);
    else setFailed(true);
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  return (
    <View style={kit.card}>
      <Heading>Suggested budget changes</Heading>
      {failed ? (
        <ErrorState
          message="Budget suggestions could not be loaded."
          onRetry={load}
        />
      ) : !items ? (
        <LoadingState label="Loading budget suggestions" />
      ) : items.length === 0 ? (
        <Text style={kit.muted}>
          No suggestions right now. They appear when spending in a category is
          well above or below its budget.
        </Text>
      ) : (
        items.map((item) => (
          <View key={item.id}>
            <Text style={kit.strong}>{formatCategory(item.category)}</Text>
            <Text style={kit.body}>
              {`Now ${formatDollars(item.currentAmount)}, suggested ${formatDollars(item.suggestedAmount)}`}
            </Text>
            <Text style={kit.muted}>
              {item.suggestedAmount > item.currentAmount
                ? "Your spending is above this budget."
                : "Your spending is well below this budget."}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}
