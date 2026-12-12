import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { lightTheme } from "../../src/constants/theme";
import { disputeResourcesApi } from "../../src/services/api/disputes";
import type { DisputeTemplate, DisputeTemplateCategory } from "../../src/services/api/types";
import { toArray } from "../../src/store/toArray";

/*
 * The templates and their categories both come from /api/disputes/templates
 * (ADR-0020: one catalogue). This screen used to carry its own category list,
 * and five of its eight ids named no category the server has, so those chips
 * always filtered to nothing.
 */
const ALL = "all";

const getSuccessColor = (rate: number) => {
  if (rate >= 75) return "#16A34A";
  if (rate >= 60) return "#D97706";
  return "#DC2626";
};

const getToneColor = (tone: string) => {
  switch (tone) {
    case "legal":
      return "#7C3AED";
    case "assertive":
      return "#DC2626";
    case "formal":
      return "#2563EB";
    case "humble":
      return "#059669";
    default:
      return "#6B7280";
  }
};

export default function TemplatesScreen() {
  const router = useRouter();
  const [templates, setTemplates] = useState<DisputeTemplate[]>([]);
  const [categories, setCategories] = useState<DisputeTemplateCategory[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState(ALL);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    fetchTemplates();
  }, []);

  const fetchTemplates = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await disputeResourcesApi.getTemplates();
      if (res.success && res.data?.templates) {
        setTemplates(toArray(res.data.templates));
        setCategories(toArray(res.data.categories));
      } else {
        // No fallback: a list shown after a failed read says the server answered.
        setError("We could not load dispute templates.");
      }
    } catch {
      setError("We could not load dispute templates.");
    }
    setLoading(false);
  };

  const filteredTemplates = templates.filter((t) => {
    const matchesCategory =
      selectedCategory === ALL || t.category.id === selectedCategory;
    const matchesSearch =
      !searchQuery ||
      t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.scenario.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const handleSelectTemplate = (template: DisputeTemplate) => {
    router.push({
      pathname: "/dispute/use-template",
      params: { templateId: template.id, templateName: template.name },
    } as never);
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons
            name="arrow-back"
            size={24}
            color={lightTheme.colors.text}
          />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Dispute Templates</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* Search */}
      <View style={styles.searchContainer}>
        <Ionicons
          name="search"
          size={20}
          color={lightTheme.colors.textSecondary}
        />
        <TextInput
          style={styles.searchInput}
          placeholder="Search templates..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholderTextColor={lightTheme.colors.textSecondary}
        />
        {searchQuery ? (
          <TouchableOpacity onPress={() => setSearchQuery("")}>
            <Ionicons
              name="close-circle"
              size={20}
              color={lightTheme.colors.textSecondary}
            />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Categories */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.categoriesContainer}
      >
        {[{ id: ALL, name: "All Templates" }, ...categories].map((cat) => (
          <TouchableOpacity
            key={cat.id}
            style={[
              styles.categoryChip,
              selectedCategory === cat.id && styles.categoryChipActive,
            ]}
            onPress={() => setSelectedCategory(cat.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: selectedCategory === cat.id }}
          >
            <Text
              style={[
                styles.categoryText,
                selectedCategory === cat.id && styles.categoryTextActive,
              ]}
            >
              {cat.name}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Templates List */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={lightTheme.colors.primary} />
        </View>
      ) : error ? (
        // The list used to fall back to LOCAL_TEMPLATES here, so a failed read
        // showed built-in letters as though the server had answered.
        <View style={styles.loadingContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={fetchTemplates}>
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          style={styles.templatesList}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.resultsText}>
            {filteredTemplates.length} templates found
          </Text>

          {filteredTemplates.map((template) => (
            <TouchableOpacity
              key={template.id}
              style={styles.templateCard}
              onPress={() => handleSelectTemplate(template)}
            >
              <View style={styles.templateHeader}>
                <Text style={styles.templateName}>{template.name}</Text>
                <View
                  style={[
                    styles.successBadge,
                    {
                      backgroundColor:
                        getSuccessColor(template.successRate) + "20",
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.successText,
                      { color: getSuccessColor(template.successRate) },
                    ]}
                  >
                    {template.successRate}% success
                  </Text>
                </View>
              </View>

              <Text style={styles.templateScenario} numberOfLines={2}>
                {template.scenario}
              </Text>

              <View style={styles.templateMeta}>
                <View
                  style={[
                    styles.toneBadge,
                    { backgroundColor: getToneColor(template.tone) + "20" },
                  ]}
                >
                  <Text
                    style={[
                      styles.toneText,
                      { color: getToneColor(template.tone) },
                    ]}
                  >
                    {template.tone}
                  </Text>
                </View>
                <Text style={styles.docsRequired}>
                  <Ionicons
                    name="document-attach-outline"
                    size={14}
                    color={lightTheme.colors.textSecondary}
                  />{" "}
                  {template.requiredDocuments.length} docs required
                </Text>
              </View>

              {template.whenToUse.length > 0 ? (
                <View style={styles.whenToUse}>
                  <Text style={styles.whenToUseLabel}>Best for:</Text>
                  <Text style={styles.whenToUseText} numberOfLines={1}>
                    {template.whenToUse[0]}
                  </Text>
                </View>
              ) : null}

              <View style={styles.templateFooter}>
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={lightTheme.colors.primary}
                />
              </View>
            </TouchableOpacity>
          ))}

          <View style={{ height: 100 }} />
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: lightTheme.colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    paddingTop: 48,
    backgroundColor: lightTheme.colors.surface,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: lightTheme.colors.text,
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    margin: 16,
    padding: 12,
    backgroundColor: lightTheme.colors.surface,
    borderRadius: 12,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 16, color: lightTheme.colors.text },
  categoriesContainer: { maxHeight: 50, paddingHorizontal: 16 },
  categoryChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: lightTheme.colors.surface,
    borderRadius: 20,
    marginRight: 8,
    gap: 6,
  },
  categoryChipActive: { backgroundColor: lightTheme.colors.primary },
  categoryText: { fontSize: 13, color: lightTheme.colors.textSecondary },
  categoryTextActive: { color: "#FFFFFF", fontWeight: "600" },
  errorText: {
    fontSize: 14,
    color: lightTheme.colors.error,
    textAlign: "center",
  },
  retryText: {
    fontSize: 14,
    color: lightTheme.colors.primary,
    fontWeight: "600",
    marginTop: 8,
  },
  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
  templatesList: { flex: 1, padding: 16 },
  resultsText: {
    fontSize: 14,
    color: lightTheme.colors.textSecondary,
    marginBottom: 12,
  },
  templateCard: {
    backgroundColor: lightTheme.colors.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
  },
  templateHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 8,
  },
  templateName: {
    fontSize: 17,
    fontWeight: "600",
    color: lightTheme.colors.text,
    flex: 1,
    marginRight: 8,
  },
  successBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
  successText: { fontSize: 12, fontWeight: "600" },
  templateScenario: {
    fontSize: 14,
    color: lightTheme.colors.textSecondary,
    marginBottom: 12,
    lineHeight: 20,
  },
  templateMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  toneBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  toneText: { fontSize: 12, fontWeight: "500", textTransform: "capitalize" },
  docsRequired: { fontSize: 13, color: lightTheme.colors.textSecondary },
  whenToUse: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: lightTheme.colors.border,
  },
  whenToUseLabel: {
    fontSize: 13,
    color: lightTheme.colors.textSecondary,
    fontWeight: "500",
  },
  whenToUseText: { fontSize: 13, color: lightTheme.colors.text, flex: 1 },
  templateFooter: {
    position: "absolute",
    right: 16,
    top: "50%",
    marginTop: -10,
  },
});
