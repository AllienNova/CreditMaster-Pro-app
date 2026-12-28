import React, { useState, useRef } from "react";
import {
  View,
  Text,
  Dimensions,
  TouchableOpacity,
  FlatList,
  Animated,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../src/hooks/useTheme";
import { withOpacity } from "../../src/constants/theme";
import { Button } from "../../src/components/Button";
import { useAuthStore } from "../../src/store/authStore";

const { width } = Dimensions.get("window");

const ONBOARDING_SLIDES = [
  {
    id: "1",
    icon: "document-text-outline",
    title: "Understand your credit report",
    description:
      "Learn what each part of a report means and what affects a score. You bring your own copy: Fynvita can't get reports yet.",
    color: "#10B981", // emerald-500
  },
  {
    id: "2",
    icon: "create-outline",
    title: "Draft dispute letters",
    description:
      "Describe something that is wrong on your report and get a draft letter. You review it and send it yourself.",
    color: "#8B5CF6", // violet-500
  },
  {
    id: "3",
    icon: "wallet-outline",
    title: "See your money in one place",
    description: "Link a bank account to track spending, bills and savings.",
    color: "#3B82F6", // blue-500
  },
  {
    id: "4",
    icon: "list-outline",
    title: "Work from a plan",
    description:
      "Pick your goals, such as paying down debt or saving for a home, and work on them step by step.",
    color: "#EC4899", // pink-500
  },
];

const LAST = ONBOARDING_SLIDES.length - 1;

export default function OnboardingScreen() {
  const router = useRouter();
  const [currentIndex, setCurrentIndex] = useState(0);
  const flatListRef = useRef<FlatList>(null);
  const scrollX = useRef(new Animated.Value(0)).current;
  const { colors, spacing, borderRadius, fontSize, fontWeight } = useTheme();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  const handleNext = () => {
    if (currentIndex < LAST) {
      flatListRef.current?.scrollToIndex({ index: currentIndex + 1 });
      setCurrentIndex(currentIndex + 1);
    } else {
      handleGetStarted();
    }
  };

  const handleGetStarted = () => {
    // Signed OUT, this is the pre-auth welcome and login is the next step.
    // Signed IN — reachable by back-navigation or a deep link — sending them
    // to a login screen they are already past is the exact bug this carousel
    // caused when the root index pointed its onboarding branch here.
    //
    // Routes to "/" rather than "/(tabs)" so the root keeps ownership of the
    // signed-in destination; no loop, because the root only sends a visitor
    // here when there is no user.
    router.replace(isAuthenticated ? "/" : "/(auth)/login");
  };

  const renderSlide = ({ item }: { item: (typeof ONBOARDING_SLIDES)[0] }) => (
    <View
      style={{
        width,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 40,
      }}
    >
      <View
        style={{
          width: 160,
          height: 160,
          borderRadius: 80,
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 40,
          backgroundColor: withOpacity(item.color, 0.12),
        }}
      >
        <Ionicons name={item.icon as keyof typeof Ionicons.glyphMap} size={80} color={item.color} />
      </View>
      <Text
        accessibilityRole="header"
        style={{
          fontSize: 28,
          fontWeight: fontWeight.bold,
          color: colors.text,
          textAlign: "center",
          marginBottom: spacing.md,
        }}
      >
        {item.title}
      </Text>
      <Text
        style={{
          fontSize: fontSize.md,
          color: colors.textSecondary,
          textAlign: "center",
          lineHeight: 24,
          marginBottom: 20,
        }}
      >
        {item.description}
      </Text>
    </View>
  );

  const renderDots = () => (
    <View
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel={`Page ${currentIndex + 1} of ${ONBOARDING_SLIDES.length}: ${ONBOARDING_SLIDES[currentIndex].title}`}
      style={{
        flexDirection: "row",
        justifyContent: "center",
        alignItems: "center",
        marginVertical: spacing.lg,
      }}
    >
      {ONBOARDING_SLIDES.map((_, index) => {
        const inputRange = [
          (index - 1) * width,
          index * width,
          (index + 1) * width,
        ];
        const dotWidth = scrollX.interpolate({
          inputRange,
          outputRange: [8, 24, 8],
          extrapolate: "clamp",
        });
        const opacity = scrollX.interpolate({
          inputRange,
          outputRange: [0.3, 1, 0.3],
          extrapolate: "clamp",
        });
        return (
          <Animated.View
            key={index}
            style={{
              height: 8,
              borderRadius: borderRadius.sm,
              marginHorizontal: spacing.xs,
              width: dotWidth,
              opacity,
              backgroundColor: ONBOARDING_SLIDES[currentIndex].color,
            }}
          />
        );
      })}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "flex-end",
          padding: spacing.md,
          paddingTop: spacing.xxl,
        }}
      >
        <TouchableOpacity
          onPress={handleGetStarted}
          accessibilityRole="button"
          accessibilityLabel="Skip introduction"
          style={{
            minWidth: 44,
            minHeight: 44,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              fontSize: fontSize.md,
              color: colors.textSecondary,
              fontWeight: fontWeight.medium,
            }}
          >
            Skip
          </Text>
        </TouchableOpacity>
      </View>

      <FlatList
        ref={flatListRef}
        data={ONBOARDING_SLIDES}
        renderItem={renderSlide}
        keyExtractor={(item) => item.id}
        getItemLayout={(_, index) => ({
          length: width,
          offset: width * index,
          index,
        })}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { x: scrollX } } }],
          { useNativeDriver: false },
        )}
        onMomentumScrollEnd={(event) => {
          const index = Math.round(event.nativeEvent.contentOffset.x / width);
          setCurrentIndex(index);
        }}
      />

      {renderDots()}

      <View style={{ padding: spacing.lg, paddingBottom: 40 }}>
        <Button
          title={currentIndex === LAST ? "Get Started" : "Next"}
          onPress={handleNext}
        />

        {/* "Get Started" goes to sign-in too, but only here is it said. */}
        {currentIndex === LAST && !isAuthenticated && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Already have an account? Sign in"
            style={{
              alignItems: "center",
              justifyContent: "center",
              marginTop: spacing.sm,
              minHeight: 44,
            }}
            onPress={() => router.push("/(auth)/login")}
          >
            <Text
              style={{ fontSize: fontSize.sm, color: colors.textSecondary }}
            >
              Already have an account?{" "}
              <Text
                style={{
                  color: colors.primary,
                  fontWeight: fontWeight.semibold,
                }}
              >
                Sign In
              </Text>
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}
