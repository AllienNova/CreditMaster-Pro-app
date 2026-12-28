import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  Alert,
} from "react-native";
import { useCallback, useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import { openExternalUrl } from "../../src/utils/openExternalUrl";
import { WEB_LINKS } from "../../src/constants/web";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "../../src/store/authStore";
import { useTheme } from "../../src/hooks/useTheme";
import { subscriptionApi } from "../../src/services/api/user";

/**
 * The plan as billing knows it. The tier on the auth store falls back to
 * "free" when it is missing, which told paying users they were on Free.
 */
type Plan =
  | { state: "loading" }
  | { state: "failed" }
  | { state: "ready"; id: string | null; name: string | null };

export default function ProfileScreen() {
  const { user, logout } = useAuthStore();
  const { colors, spacing, borderRadius, fontSize, fontWeight } = useTheme();
  const [plan, setPlan] = useState<Plan>({ state: "loading" });

  const loadPlan = useCallback(async () => {
    setPlan({ state: "loading" });
    const res = await subscriptionApi.getBillingSettings();
    setPlan(
      res.success && res.data
        ? { state: "ready", id: res.data.planId, name: res.data.planName }
        : { state: "failed" },
    );
  }, []);

  useEffect(() => {
    void loadPlan();
  }, [loadPlan]);

  const signOut = async () => {
    try {
      await logout();
    } catch {
      Alert.alert(
        "Could not sign you out",
        "You are still signed in. Check your connection and try again.",
      );
      return;
    }
    router.replace("/(auth)/login");
  };

  const openPage = (url: string) => {
    openExternalUrl(url).catch(() =>
      Alert.alert("Could not open your browser", `You can read it at ${url}`),
    );
  };

  const handleLogout = () => {
    Alert.alert("Sign Out", "Are you sure you want to sign out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        style: "destructive",
        onPress: () => void signOut(),
      },
    ]);
  };

  const menuSections = [
    {
      title: "Account",
      items: [
        {
          icon: "person-outline",
          label: "Edit Profile",
          route: "/settings/profile",
        },
        {
          icon: "card-outline",
          label: "Subscription",
          route: "/billing/subscription",
        },
        {
          icon: "notifications-outline",
          label: "Notifications",
          route: "/settings/notifications",
        },
        {
          icon: "lock-closed-outline",
          label: "Security",
          route: "/settings/privacy",
        },
      ],
    },
    {
      title: "Support",
      items: [
        {
          icon: "help-circle-outline",
          label: "Help Center",
          route: "/help",
        },
        {
          icon: "chatbubble-outline",
          label: "Contact Us",
          route: "/help/contact",
        },
        {
          icon: "document-text-outline",
          label: "Terms of Service",
          url: WEB_LINKS.terms,
        },
        {
          icon: "shield-outline",
          label: "Privacy Policy",
          url: WEB_LINKS.privacyPolicy,
        },
        {
          icon: "hand-left-outline",
          label: "Privacy Settings",
          route: "/settings/privacy",
        },
      ],
    },
    {
      title: "Services",
      items: [
        {
          icon: "card-outline",
          label: "Billing",
          route: "/billing",
        },
        {
          icon: "folder-outline",
          label: "Documents",
          route: "/documents",
        },
        {
          icon: "chatbox-outline",
          label: "AI Assistant",
          route: "/financial-intelligence/chat",
        },
        {
          icon: "storefront-outline",
          label: "Marketplace",
          route: "/marketplace",
        },
      ],
    },
    {
      title: "App",
      items: [
        {
          icon: "information-circle-outline",
          label: "About",
          url: WEB_LINKS.about,
        },
      ],
    },
  ];

  const styles = useMemo(
    () => ({
      container: { flex: 1, backgroundColor: colors.background } as const,
      header: { padding: spacing.lg, paddingTop: 60 } as const,
      title: {
        fontSize: 28,
        fontWeight: fontWeight.bold,
        color: colors.text,
      } as const,
      profileCard: {
        alignItems: "center" as const,
        backgroundColor: colors.surface,
        marginHorizontal: spacing.md,
        borderRadius: borderRadius.lg,
        padding: spacing.lg,
        marginBottom: spacing.md,
      },
      avatarContainer: {
        position: "relative" as const,
        marginBottom: spacing.md,
      },
      avatar: { width: 80, height: 80, borderRadius: 40 },
      avatarPlaceholder: {
        width: 80,
        height: 80,
        borderRadius: 40,
        backgroundColor: colors.primary,
        alignItems: "center" as const,
        justifyContent: "center" as const,
      },
      avatarText: {
        fontSize: 32,
        fontWeight: fontWeight.bold,
        color: colors.white,
      },
      userName: {
        fontSize: fontSize.xl,
        fontWeight: fontWeight.semibold,
        color: colors.text,
      },
      userEmail: {
        fontSize: fontSize.sm,
        color: colors.textSecondary,
        marginBottom: spacing.sm,
      },
      planText: { fontSize: fontSize.sm, color: colors.text },
      planLink: {
        minHeight: 44,
        justifyContent: "center" as const,
        paddingHorizontal: spacing.md,
      },
      planLinkText: {
        fontSize: fontSize.sm,
        fontWeight: fontWeight.semibold,
        color: colors.primaryDark,
      },
      menuSection: { marginBottom: spacing.md },
      sectionTitle: {
        fontSize: 13,
        fontWeight: fontWeight.semibold,
        color: colors.textSecondary,
        marginLeft: spacing.lg,
        marginBottom: spacing.xs,
        textTransform: "uppercase" as const,
      },
      menuCard: {
        backgroundColor: colors.surface,
        marginHorizontal: spacing.md,
        borderRadius: borderRadius.lg,
      },
      menuItem: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        justifyContent: "space-between" as const,
        minHeight: 48,
        padding: spacing.md,
      },
      menuItemBorder: {
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
      },
      menuItemLeft: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
      },
      menuItemLabel: {
        fontSize: 15,
        color: colors.text,
        marginLeft: spacing.md,
      },
      signOutButton: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        justifyContent: "center" as const,
        backgroundColor: colors.surface,
        marginHorizontal: spacing.md,
        borderRadius: borderRadius.lg,
        padding: spacing.md,
        marginTop: spacing.md,
      },
      signOutText: {
        fontSize: fontSize.md,
        fontWeight: fontWeight.medium,
        color: colors.error,
        marginLeft: 8,
      },
      versionText: {
        textAlign: "center" as const,
        fontSize: fontSize.xs,
        color: colors.textSecondary,
        marginTop: spacing.lg,
      },
    }),
    [colors, spacing, borderRadius, fontSize, fontWeight],
  );

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Profile</Text>
      </View>

      {/* Profile Card */}
      <View style={styles.profileCard}>
        <View style={styles.avatarContainer}>
          {user?.avatar_url ? (
            <Image
              source={{ uri: user.avatar_url }}
              style={styles.avatar}
              accessibilityLabel="Your profile photo"
            />
          ) : (
            <View
              style={styles.avatarPlaceholder}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {user?.name ? (
                <Text style={styles.avatarText}>{user.name.charAt(0)}</Text>
              ) : (
                <Ionicons name="person" size={36} color={colors.white} />
              )}
            </View>
          )}
        </View>
        {user?.name ? <Text style={styles.userName}>{user.name}</Text> : null}
        {user?.email ? (
          <Text style={styles.userEmail}>{user.email}</Text>
        ) : null}
        <Text accessibilityLiveRegion="polite" style={styles.planText}>
          {plan.state === "loading"
            ? "Loading your plan…"
            : plan.state === "ready" && plan.name
              ? `${plan.name} plan`
              : "Plan not available"}
        </Text>
        {plan.state === "failed" ? (
          <TouchableOpacity
            style={styles.planLink}
            onPress={() => void loadPlan()}
            accessibilityRole="button"
            accessibilityLabel="Try loading your plan again"
          >
            <Text style={styles.planLinkText}>Try again</Text>
          </TouchableOpacity>
        ) : null}
        {plan.state === "ready" && plan.id === "free" ? (
          <TouchableOpacity
            style={styles.planLink}
            onPress={() => router.push("/billing/subscription")}
            accessibilityRole="button"
            accessibilityLabel="See plans"
          >
            <Text style={styles.planLinkText}>See plans</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Menu Sections */}
      {menuSections.map((section, sectionIndex) => (
        <View key={sectionIndex} style={styles.menuSection}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            {section.title}
          </Text>
          <View style={styles.menuCard}>
            {section.items.map((item, itemIndex) => (
              <TouchableOpacity
                key={itemIndex}
                style={[
                  styles.menuItem,
                  itemIndex < section.items.length - 1 && styles.menuItemBorder,
                ]}
                onPress={() => {
                  if ("url" in item && item.url) {
                    openPage(item.url);
                  } else if ("route" in item && item.route) {
                    router.push(item.route as never);
                  }
                }}
                accessibilityRole={"url" in item && item.url ? "link" : "button"}
                accessibilityLabel={item.label}
                accessibilityHint={"url" in item && item.url ? "Opens in your browser" : undefined}
              >
                <View style={styles.menuItemLeft}>
                  <Ionicons
                    name={item.icon as keyof typeof Ionicons.glyphMap}
                    size={22}
                    color={colors.textSecondary}
                  />
                  <Text style={styles.menuItemLabel}>{item.label}</Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ))}

      {/* Sign Out Button */}
      <TouchableOpacity
        style={styles.signOutButton}
        onPress={handleLogout}
        accessibilityRole="button"
        accessibilityLabel="Sign Out"
      >
        <Ionicons name="log-out-outline" size={22} color={colors.error} />
        <Text style={styles.signOutText}>Sign Out</Text>
      </TouchableOpacity>

      {/* App Version */}
      <Text style={styles.versionText}>Fynvita v1.0.0</Text>
      <View style={{ height: 100 }} />
    </ScrollView>
  );
}
