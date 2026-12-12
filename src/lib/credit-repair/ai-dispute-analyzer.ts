/**
 * AI-Powered Dispute Analyzer
 *
 * Uses LLMs to analyze credit report items and generate optimal dispute strategies.
 * Integrates with multiple AI providers for consensus-based recommendations.
 */

// ============================================================================
// TYPES
// ============================================================================

export interface CreditReportItem {
  id: string;
  type: "account" | "inquiry" | "public_record" | "collection";
  creditorName: string;
  accountNumber?: string;
  status: "open" | "closed" | "collection" | "charged_off" | "paid";
  balance?: number;
  creditLimit?: number;
  paymentHistory?: string; // e.g., "CCCCCCLLLL30CCCC"
  dateOpened?: Date;
  dateReported?: Date;
  bureau: "experian" | "equifax" | "transunion";
  isNegative: boolean;
  remarks?: string[];
}

export interface DisputeReason {
  code: string;
  description: string;
  legalBasis: string;
  /**
   * Order in which to try this reason when several apply: 1 = try first, and
   * equal values tie. An ordinal, not a rate. No outcome data exists behind any
   * success figure for these reasons (G-010), so none is stored, and this
   * field must never be rendered or passed to a model as a likelihood.
   */
  priority: number;
  timeToResolve: number; // Days
}

export interface DisputeStrategy {
  itemId: string;
  recommendedReasons: DisputeReason[];
  primaryReason: DisputeReason;
  letterTemplate: string;
  supportingDocuments: string[];
  /**
   * Facts about the item that make it harder for a furnisher to verify (for
   * example, no account number reported). Used only to order items whose
   * primary reasons tie; not a likelihood.
   */
  verificationFactors: string[];
  estimatedImpact: {
    timeframe: string;
  };
  aiAnalysis: string;
  alternativeStrategies: DisputeReason[];
  warnings: string[];
}

export interface DisputeAnalysisResult {
  items: CreditReportItem[];
  strategies: DisputeStrategy[];
  prioritizedItems: string[]; // Item IDs in priority order
  overallImpact: {
    estimatedTimeframe: string;
  };
  summary: string;
}

export interface AnalyzerConfig {
  userId: string;
  currentScore?: number;
  targetScore?: number;
  aggressiveness: "conservative" | "moderate" | "aggressive";
  /**
   * reason_priority: items whose primary reason has the lowest `priority`
   * first. time_to_resolve: shortest statutory window first. There is no
   * score-impact ordering: no outcome data supports a per-item point estimate.
   */
  prioritize: "reason_priority" | "time_to_resolve";
}

// ============================================================================
// DISPUTE REASONS DATABASE
// ============================================================================

// `priority` reproduces the order this catalogue has always been tried in.
// It replaced per-reason "success rates" that no outcome data supported.

export const DISPUTE_REASONS: Record<string, DisputeReason> = {
  NOT_MINE: {
    code: "NOT_MINE",
    description: "This account does not belong to me",
    legalBasis: "FCRA Section 611 - Procedure in case of disputed accuracy",
    priority: 6,
    timeToResolve: 30,
  },
  INCORRECT_BALANCE: {
    code: "INCORRECT_BALANCE",
    description: "The balance reported is incorrect",
    legalBasis: "FCRA Section 623 - Responsibilities of furnishers",
    priority: 8,
    timeToResolve: 30,
  },
  INCORRECT_STATUS: {
    code: "INCORRECT_STATUS",
    description: "The account status is being reported incorrectly",
    legalBasis: "FCRA Section 623(a)(2) - Duty to correct and update",
    priority: 9,
    timeToResolve: 30,
  },
  INCORRECT_DATE: {
    code: "INCORRECT_DATE",
    description: "The dates reported are inaccurate",
    legalBasis: "FCRA Section 605 - Requirements relating to information",
    priority: 7,
    timeToResolve: 30,
  },
  PAID_COLLECTION: {
    code: "PAID_COLLECTION",
    description: "This collection was paid but still shows as unpaid",
    legalBasis: "FCRA Section 623(a)(2) - Duty to correct and update",
    priority: 5,
    timeToResolve: 30,
  },
  OBSOLETE_DEBT: {
    code: "OBSOLETE_DEBT",
    description: "This account is beyond the 7-year reporting period",
    legalBasis:
      "FCRA Section 605(a) - Information excluded from consumer reports",
    priority: 2,
    timeToResolve: 30,
  },
  DUPLICATE_ACCOUNT: {
    code: "DUPLICATE_ACCOUNT",
    description: "This account is being reported multiple times",
    legalBasis: "FCRA Section 611(a)(5)(A) - Reinvestigation requirements",
    priority: 4,
    timeToResolve: 30,
  },
  UNAUTHORIZED_INQUIRY: {
    code: "UNAUTHORIZED_INQUIRY",
    description: "I did not authorize this credit inquiry",
    legalBasis: "FCRA Section 604 - Permissible purposes of consumer reports",
    priority: 3,
    timeToResolve: 30,
  },
  IDENTITY_THEFT: {
    code: "IDENTITY_THEFT",
    description: "This account was opened fraudulently due to identity theft",
    legalBasis:
      "FCRA Section 605B - Block of information resulting from identity theft",
    priority: 1,
    timeToResolve: 45,
  },
  MIXED_FILE: {
    code: "MIXED_FILE",
    description:
      "Information from another consumer has been mixed into my file",
    legalBasis: "FCRA Section 607(b) - Accuracy of report",
    priority: 5,
    timeToResolve: 45,
  },
  LATE_PAYMENT_INCORRECT: {
    code: "LATE_PAYMENT_INCORRECT",
    description: "The late payment history is inaccurate",
    legalBasis: "FCRA Section 623(a)(1) - Duty to provide accurate information",
    priority: 10,
    timeToResolve: 30,
  },
  RE_AGING: {
    code: "RE_AGING",
    description: "The account date has been illegally re-aged",
    legalBasis: "FCRA Section 605(c) - Running of reporting period",
    priority: 3,
    timeToResolve: 30,
  },
};

// ============================================================================
// LETTER TEMPLATES
// ============================================================================

const LETTER_TEMPLATES: Record<string, string> = {
  STANDARD_DISPUTE: `[YOUR NAME]
[YOUR ADDRESS]
[CITY, STATE ZIP]

[DATE]

[CREDIT BUREAU NAME]
[BUREAU ADDRESS]

RE: Dispute of Inaccurate Information
Account: [CREDITOR NAME] - [ACCOUNT NUMBER]

To Whom It May Concern:

I am writing to dispute the following information in my credit file. The item(s) I am disputing is/are also identified on the attached copy of the report I received.

This item is [DISPUTE REASON] because [SPECIFIC EXPLANATION].

Under the Fair Credit Reporting Act, Section 611 (15 U.S.C. § 1681i), you are required to investigate this dispute within 30 days of receiving this letter.

I am requesting that [REQUESTED ACTION].

Please investigate this matter and [delete/correct] the disputed item(s) as soon as possible.

Sincerely,
[YOUR NAME]

Enclosures:
- Copy of credit report with disputed item(s) highlighted
- [SUPPORTING DOCUMENTS]`,

  DEBT_VALIDATION: `[YOUR NAME]
[YOUR ADDRESS]
[CITY, STATE ZIP]

[DATE]

[COLLECTION AGENCY NAME]
[AGENCY ADDRESS]

RE: Debt Validation Request
Account Reference: [ACCOUNT NUMBER]
Amount Claimed: [AMOUNT]

To Whom It May Concern:

I am writing in response to your [letter/call] dated [DATE] regarding the above-referenced account.

Under the Fair Debt Collection Practices Act, Section 809(b), I am requesting validation of this alleged debt.

Please provide the following:
1. Verification of the amount claimed, including itemization of principal, interest, and fees
2. The name and address of the original creditor
3. A copy of the original signed contract or agreement
4. Proof that you are licensed to collect debts in my state
5. Proof that the statute of limitations has not expired

Until you provide proper validation, you must cease all collection activities on this account.

Sincerely,
[YOUR NAME]`,

  GOODWILL_DELETION: `[YOUR NAME]
[YOUR ADDRESS]
[CITY, STATE ZIP]

[DATE]

[CREDITOR NAME]
[CREDITOR ADDRESS]

RE: Goodwill Adjustment Request
Account: [ACCOUNT NUMBER]

Dear [CREDITOR NAME] Customer Service,

I am writing to request a goodwill adjustment to remove the late payment(s) reported on my account.

I have been a loyal customer since [DATE], and this was an isolated incident caused by [BRIEF EXPLANATION].

Since then, I have [POSITIVE ACTIONS TAKEN]. My account is now current and in good standing.

I understand that accurate reporting is important, but I am asking for your consideration given my otherwise positive payment history.

Would you please consider removing the late payment notation as a goodwill gesture? This would greatly help my credit profile.

Thank you for your time and consideration.

Sincerely,
[YOUR NAME]`,
};

// ============================================================================
// AI DISPUTE ANALYZER
// ============================================================================

export class AIDisputeAnalyzer {
  private config: AnalyzerConfig;

  constructor(config: AnalyzerConfig) {
    this.config = config;
  }

  async analyzeItems(
    items: CreditReportItem[],
  ): Promise<DisputeAnalysisResult> {
    const negativeItems = items.filter((item) => item.isNegative);
    const strategies: DisputeStrategy[] = [];

    for (const item of negativeItems) {
      const strategy = await this.generateStrategy(item);
      strategies.push(strategy);
    }

    // Prioritize items based on config
    const prioritizedItems = this.prioritizeItems(strategies);

    // Calculate overall impact
    const overallImpact = this.calculateOverallImpact(
      strategies,
      prioritizedItems,
    );

    // Generate summary
    const summary = this.generateSummary(strategies, overallImpact);

    return {
      items,
      strategies,
      prioritizedItems,
      overallImpact,
      summary,
    };
  }

  private async generateStrategy(
    item: CreditReportItem,
  ): Promise<DisputeStrategy> {
    const applicableReasons = this.findApplicableReasons(item);
    const primaryReason = this.selectPrimaryReason(applicableReasons);
    const letterTemplate = this.generateLetter(item, primaryReason);
    const supportingDocuments = this.identifyDocuments(item, primaryReason);
    const estimatedImpact = { timeframe: "30-45 days" };
    const aiAnalysis = this.generateAIAnalysis(item, applicableReasons);
    const warnings = this.identifyWarnings(item);

    return {
      itemId: item.id,
      recommendedReasons: applicableReasons,
      primaryReason,
      letterTemplate,
      supportingDocuments,
      verificationFactors: this.identifyVerificationFactors(item),
      estimatedImpact,
      aiAnalysis,
      alternativeStrategies: applicableReasons.slice(1),
      warnings,
    };
  }

  private findApplicableReasons(item: CreditReportItem): DisputeReason[] {
    const reasons: DisputeReason[] = [];

    // OBSOLETE_DEBT is deliberately NOT inferred from the account's age.
    //
    // FCRA 15 U.S.C. 1681c(a) runs the seven-year clock from "the date of the
    // commencement of the delinquency which immediately preceded" the adverse
    // action — NOT from the date the account was opened. A card opened in 2016
    // that first went delinquent last year is fully reportable, and telling the
    // user to dispute it as time-barred is wrong advice about a regulated
    // process.
    //
    // The date this needs does not exist in `credit_accounts`; there is no
    // first-delinquency column. Inferring it from `opened_date` produced
    // exactly that wrong advice — a 2019 account was ranked as the user's top
    // dispute opportunity, because OBSOLETE_DEBT sits near the top of the
    // catalogue's priority order and therefore won the primary slot.
    //
    // The reason stays in DISPUTE_REASONS so a user can still choose it
    // knowingly. Restoring the automatic inference needs the first-delinquency
    // date stored, not a cleverer guess at it.

    // Collections
    if (item.type === "collection") {
      if (item.status === "paid") {
        reasons.push(DISPUTE_REASONS.PAID_COLLECTION);
      }
      reasons.push(DISPUTE_REASONS.NOT_MINE);
      reasons.push(DISPUTE_REASONS.INCORRECT_BALANCE);
    }

    // Inquiries
    if (item.type === "inquiry") {
      reasons.push(DISPUTE_REASONS.UNAUTHORIZED_INQUIRY);
    }

    // General reasons applicable to most items
    reasons.push(DISPUTE_REASONS.INCORRECT_STATUS);
    reasons.push(DISPUTE_REASONS.INCORRECT_DATE);

    // Account-specific
    if (item.type === "account") {
      if (
        item.paymentHistory?.includes("30") ||
        item.paymentHistory?.includes("60") ||
        item.paymentHistory?.includes("90")
      ) {
        reasons.push(DISPUTE_REASONS.LATE_PAYMENT_INCORRECT);
      }
      reasons.push(DISPUTE_REASONS.INCORRECT_BALANCE);
    }

    // Catalogue priority order, or fastest statutory window when aggressive.
    return reasons.sort((a, b) => {
      if (this.config.aggressiveness === "aggressive") {
        return a.timeToResolve - b.timeToResolve;
      }
      return a.priority - b.priority;
    });
  }

  private selectPrimaryReason(reasons: DisputeReason[]): DisputeReason {
    if (reasons.length === 0) {
      return DISPUTE_REASONS.NOT_MINE;
    }

    switch (this.config.prioritize) {
      case "time_to_resolve":
        return reasons.reduce((a, b) =>
          a.timeToResolve < b.timeToResolve ? a : b,
        );
      case "reason_priority":
      default:
        return reasons.reduce((a, b) => (a.priority < b.priority ? a : b));
    }
  }

  private generateLetter(
    item: CreditReportItem,
    reason: DisputeReason,
  ): string {
    let template = LETTER_TEMPLATES.STANDARD_DISPUTE;

    if (item.type === "collection" && reason.code !== "PAID_COLLECTION") {
      template = LETTER_TEMPLATES.DEBT_VALIDATION;
    }

    // Replace placeholders
    template = template
      .replace("[CREDITOR NAME]", item.creditorName)
      .replace("[ACCOUNT NUMBER]", item.accountNumber || "N/A")
      .replace("[DISPUTE REASON]", reason.description.toLowerCase())
      .replace("[SPECIFIC EXPLANATION]", this.generateExplanation(item, reason))
      .replace("[REQUESTED ACTION]", this.generateRequestedAction(reason));

    return template;
  }

  private generateExplanation(
    item: CreditReportItem,
    reason: DisputeReason,
  ): string {
    const explanations: Record<string, string> = {
      NOT_MINE:
        "I have never had an account with this creditor and do not recognize this debt",
      INCORRECT_BALANCE: `the balance shown ($${item.balance || 0}) does not match my records`,
      INCORRECT_STATUS: `the account is being reported as ${item.status} when it should be reported differently`,
      INCORRECT_DATE:
        "the dates associated with this account do not match my records",
      PAID_COLLECTION:
        "I have documentation showing this debt was paid in full",
      OBSOLETE_DEBT:
        "this account is more than 7 years old and should no longer be reported",
      UNAUTHORIZED_INQUIRY:
        "I did not apply for credit with this company and did not authorize this inquiry",
      IDENTITY_THEFT:
        "this account was opened without my knowledge or authorization as a result of identity theft",
    };
    return explanations[reason.code] || reason.description;
  }

  private generateRequestedAction(reason: DisputeReason): string {
    const actions: Record<string, string> = {
      NOT_MINE: "delete this account from my credit report immediately",
      INCORRECT_BALANCE: "correct the balance to reflect the accurate amount",
      INCORRECT_STATUS:
        "update the account status to reflect the correct information",
      INCORRECT_DATE:
        "correct the dates to accurately reflect my account history",
      PAID_COLLECTION:
        "update this account to show as paid/closed or delete it from my report",
      OBSOLETE_DEBT: "delete this obsolete account from my credit report",
      UNAUTHORIZED_INQUIRY:
        "remove this unauthorized inquiry from my credit report",
      IDENTITY_THEFT:
        "block and delete all information related to this fraudulent account",
    };
    return actions[reason.code] || "delete or correct the disputed item(s)";
  }

  private identifyDocuments(
    item: CreditReportItem,
    reason: DisputeReason,
  ): string[] {
    const docs: string[] = ["Copy of credit report with item highlighted"];

    if (reason.code === "IDENTITY_THEFT") {
      docs.push("FTC Identity Theft Report");
      docs.push("Police report (if filed)");
      docs.push("Copy of government-issued ID");
    }

    if (reason.code === "PAID_COLLECTION") {
      docs.push("Payment receipt or confirmation");
      docs.push("Bank statement showing payment");
    }

    if (reason.code === "INCORRECT_BALANCE") {
      docs.push("Account statements showing correct balance");
    }

    return docs;
  }

  private generateAIAnalysis(
    item: CreditReportItem,
    reasons: DisputeReason[],
  ): string {
    const analyses: string[] = [];

    if (item.type === "collection") {
      analyses.push(
        `This collection account from ${item.creditorName} is negatively impacting your score.`,
      );
    }

    if (reasons.some((r) => r.code === "OBSOLETE_DEBT")) {
      analyses.push(
        "This item may be past the 7-year reporting limit and could be removed based on age alone.",
      );
    }

    // No outcome data supports a success figure for any reason (G-010), so the
    // analysis names the legal basis instead of a rate.
    if (reasons.length > 0) {
      analyses.push(`Recommended basis: ${reasons[0].legalBasis}.`);
    }

    return analyses.join(" ");
  }

  private identifyWarnings(item: CreditReportItem): string[] {
    const warnings: string[] = [];

    if (item.type === "collection" && item.balance && item.balance > 5000) {
      warnings.push(
        "Large balance collections may be more aggressively defended by creditors.",
      );
    }

    if (
      item.dateReported &&
      Date.now() - item.dateReported.getTime() < 30 * 24 * 60 * 60 * 1000
    ) {
      warnings.push(
        "Recently reported items may take longer to dispute successfully.",
      );
    }

    return warnings;
  }

  /**
   * Facts about the item that leave a furnisher less to verify against. They
   * order items whose primary reasons tie; they are not odds of removal.
   */
  private identifyVerificationFactors(item: CreditReportItem): string[] {
    const factors: string[] = [];
    if (item.type === "collection" && !item.accountNumber) {
      factors.push("No account number is reported for this collection");
    }
    if (
      item.dateOpened &&
      Date.now() - item.dateOpened.getTime() > 5 * 365 * 24 * 60 * 60 * 1000
    ) {
      factors.push("The account was opened more than five years ago");
    }
    return factors;
  }

  private prioritizeItems(strategies: DisputeStrategy[]): string[] {
    return strategies
      .sort((a, b) => {
        if (this.config.prioritize === "time_to_resolve") {
          return a.primaryReason.timeToResolve - b.primaryReason.timeToResolve;
        }
        return (
          a.primaryReason.priority - b.primaryReason.priority ||
          b.verificationFactors.length - a.verificationFactors.length
        );
      })
      .map((s) => s.itemId);
  }

  private calculateOverallImpact(
    _strategies: DisputeStrategy[],
    _prioritizedItems: string[],
  ): DisputeAnalysisResult["overallImpact"] {
    // No point gain or success probability is estimated: nothing in the system
    // holds outcome data that could support either (G-010). The window is the
    // FCRA reinvestigation period plus mailing time.
    return { estimatedTimeframe: "60-90 days" };
  }

  private generateSummary(
    strategies: DisputeStrategy[],
    overallImpact: DisputeAnalysisResult["overallImpact"],
  ): string {
    const totalItems = strategies.length;
    return (
      `Analysis complete. Found ${totalItems} disputable ${totalItems === 1 ? "item" : "items"}. ` +
      `Allow about ${overallImpact.estimatedTimeframe} for these disputes, including the bureaus' 30-day investigation window. ` +
      `Recommended approach: ${this.config.aggressiveness}.`
    );
  }
}

/**
 * Effort a dispute asks of the user, read from the documents it needs: only the
 * report copy is easy, one more document is medium, more than that is hard.
 * A description of the paperwork, not of the odds.
 */
export function effortFromDocuments(
  documents: string[],
): "easy" | "medium" | "hard" {
  if (documents.length <= 1) return "easy";
  if (documents.length === 2) return "medium";
  return "hard";
}

// Export factory
export function createDisputeAnalyzer(
  config: AnalyzerConfig,
): AIDisputeAnalyzer {
  return new AIDisputeAnalyzer(config);
}
