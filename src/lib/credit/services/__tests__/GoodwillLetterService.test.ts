/**
 * GoodwillLetterService template ordering (G-010).
 *
 * Templates used to carry invented "success rates" (0.52, 0.45, 0.42, 0.38,
 * 0.35) and usage counts, and recommendations were sorted by that rate. The
 * rate is replaced by an ordinal `priority`; these tests pin that the
 * suggestion order is the one the rates produced, and that no rate or count
 * remains on a template.
 */

jest.mock("@supabase/supabase-js", () => ({
  createClient: jest.fn(() => ({})),
}));

import { GoodwillLetterService } from "@/lib/credit/services/GoodwillLetterService";

const service = new GoodwillLetterService("http://localhost", "test-key");

const ALL_SITUATIONS = {
  hasLongHistory: true,
  isFirstTimeLate: true,
  isPaidInFull: true,
  hadHardship: true,
  isMedicalDebt: true,
};

describe("GoodwillLetterService.getRecommendedTemplates", () => {
  it("orders every template by priority, in the order the old rates gave", () => {
    const types = service
      .getRecommendedTemplates(ALL_SITUATIONS)
      .map((t) => t.type);

    // Old rates, descending: long_term 0.52, late 0.45, medical 0.42,
    // hardship 0.38, paid_in_full 0.35.
    expect(types).toEqual([
      "long_term_customer",
      "late_payment",
      "medical_debt",
      "hardship",
      "paid_in_full",
    ]);
  });

  it("puts a higher-priority template first regardless of push order", () => {
    // Pushed as paid_in_full, then hardship; hardship (4) comes before
    // paid_in_full (5).
    const types = service
      .getRecommendedTemplates({
        hasLongHistory: false,
        isFirstTimeLate: false,
        isPaidInFull: true,
        hadHardship: true,
        isMedicalDebt: false,
      })
      .map((t) => t.type);

    expect(types).toEqual(["hardship", "paid_in_full"]);
  });

  it("returns nothing when no situation applies", () => {
    expect(
      service.getRecommendedTemplates({
        hasLongHistory: false,
        isFirstTimeLate: false,
        isPaidInFull: false,
        hadHardship: false,
        isMedicalDebt: false,
      }),
    ).toEqual([]);
  });
});

describe("LETTER_TEMPLATES", () => {
  it("carries ordinal priorities 1..n and no rate or usage count", () => {
    const templates = service.getTemplates();
    const priorities = templates.map((t) => t.priority).sort((a, b) => a - b);

    expect(priorities).toEqual(templates.map((_, i) => i + 1));
    for (const template of templates) {
      expect(template).not.toHaveProperty("successRate");
      expect(template).not.toHaveProperty("useCount");
    }
  });
});
