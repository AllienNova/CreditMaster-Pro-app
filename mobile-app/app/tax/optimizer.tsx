/**
 * Tax tips from the reader's stored tax profile.
 *
 * Reads the API directly instead of the tax store, whose fetchTips drops
 * errors: a failed request would show here as "no tips for you".
 */

import React, { useCallback, useEffect, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Button } from "../../src/components/Button";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ScreenError } from "../../src/components/ScreenError";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { taxTipsApi, type TaxTipView } from "../../src/services/api/tax";
import { formatMoney, LOAD_ERROR, taxStyles } from "./index";

const TITLE = "Tax tips";

interface Tips {
  tips: TaxTipView[];
  profileMissing: boolean;
}

export default function TaxOptimizerScreen() {
  const router = useRouter();
  const [data, setData] = useState<Tips | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setData(null);
    setError(null);
    const response = await taxTipsApi.getTips();
    if (response.success && response.data) setData(response.data);
    else setError(response.error?.message ?? LOAD_ERROR);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dismiss = async (tip: TaxTipView) => {
    const response = await taxTipsApi.dismissTip(tip.id);
    if (!response.success) {
      Alert.alert("Not hidden", "That tip is still in your list. Try again.");
      return;
    }
    setData(
      (current) =>
        current && {
          ...current,
          tips: current.tips.filter(({ id }) => id !== tip.id),
        },
    );
  };

  if (error) {
    return <ScreenError title={TITLE} message={error} onRetry={load} />;
  }
  if (!data) {
    return <ScreenLoading title={TITLE} message="Loading tips" />;
  }

  return (
    <SafeAreaView style={taxStyles.screen} edges={["top"]}>
      <ScreenHeader title={TITLE} />
      <ScrollView contentContainerStyle={taxStyles.content}>
        {data.tips.length === 0 && (
          <View style={taxStyles.card}>
            <Text accessibilityRole="header" style={taxStyles.heading}>
              {data.profileMissing ? "No tax details on file" : "No tips now"}
            </Text>
            <Text style={taxStyles.muted}>
              {data.profileMissing
                ? "Tips here need saved tax details, and we have none for you. You can still enter figures and see where you have room to lower your tax."
                : "We looked at your tax details and found nothing to suggest."}
            </Text>
            <Button
              title="Estimate my tax"
              variant="outline"
              onPress={() => router.push("/tax" as never)}
            />
          </View>
        )}
        {data.tips.map((tip) => (
          <TipCard key={tip.id} tip={tip} onDismiss={() => dismiss(tip)} />
        ))}
        <Text style={taxStyles.muted}>
          These are estimates, not tax advice. Check with a tax professional
          before you act.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function TipCard({
  tip,
  onDismiss,
}: {
  tip: TaxTipView;
  onDismiss: () => void;
}) {
  const [showSteps, setShowSteps] = useState(false);
  return (
    <View style={taxStyles.card}>
      <Text accessibilityRole="header" style={taxStyles.heading}>
        {tip.title}
      </Text>
      <Text style={taxStyles.muted}>{tip.description}</Text>
      {tip.potentialSavings > 0 && (
        <Text style={taxStyles.itemTitle}>
          About {formatMoney(tip.potentialSavings)} less tax
        </Text>
      )}
      {showSteps &&
        tip.actionSteps.map((step, index) => (
          <Text key={step} style={taxStyles.muted}>
            {index + 1}. {step}
          </Text>
        ))}
      <View style={taxStyles.actions}>
        {tip.actionSteps.length > 0 && (
          <Button
            title={showSteps ? "Hide steps" : "Show steps"}
            accessibilityLabel={`${showSteps ? "Hide" : "Show"} steps for ${tip.title}`}
            variant="outline"
            size="sm"
            onPress={() => setShowSteps((current) => !current)}
          />
        )}
        <Button
          title="Hide this tip"
          accessibilityLabel={`Hide ${tip.title}`}
          variant="outline"
          size="sm"
          onPress={onDismiss}
        />
      </View>
    </View>
  );
}
