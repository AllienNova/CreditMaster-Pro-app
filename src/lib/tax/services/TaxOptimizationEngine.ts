/**
 * Tax Optimization Engine
 *
 * Main orchestrator for tax optimization analysis and recommendations.
 * Coordinates multiple specialized services to provide comprehensive tax guidance.
 *
 * SECURITY & COMPLIANCE:
 * - All recommendations logged for audit trail
 * - Disclaimers required on all tax advice
 * - PII handling follows GDPR/CCPA guidelines
 * - No tax data stored in logs
 *
 * LEGISLATION AWARENESS:
 * - Federal figures come from ../federal-tax-figures for the profile's tax year
 * - An unsupported tax year throws rather than using another year's figures
 *
 * @module TaxOptimizationEngine
 */

import { getEstimatedTaxDueDates } from "../estimated-tax-due-dates";
import { calculateInstallmentPenalty } from "../estimated-tax-penalty";
import {
  getDeductibleIraLimit,
  getHsaCoverageNote,
  getHsaLimit,
  getIraLimit,
  getPlanAssumptionNote,
  getRothCatchUpNote,
  getSpousalPayNote,
  getWorkplaceDeferralLimit,
} from "../contribution-limits";
import { calculateSepIraLimit } from "../self-employment-tax";
import { getServiceRoleClient } from "@/lib/supabase/service-role";

const supabase = getServiceRoleClient();
import {
  TaxBracketCalculator,
  TaxCalculationResult,
} from "./TaxBracketCalculator";
import {
  RetirementAccountOptimizer,
  RetirementOptimizationResult,
} from "./RetirementAccountOptimizer";
import {
  TaxProfile,
  FilingStatus,
  OptimizationGoal,
  TaxAccountType,
} from "../types/tax-profile.types";
import {
  TaxRecommendation,
  RecommendationPriority,
  RecommendationStatus,
  getTaxStrategies,
  StrategyCategory,
} from "../types/tax-strategy.types";
import { getFederalTaxFigures } from "../federal-tax-figures";
import type { TaxOptimizationResult, TaxSavingsOpportunity } from "../types";

// ============================================================================
// QUARTERLY ESTIMATED TAX TYPES
// ============================================================================

/**
 * Represents a single quarter's estimated tax payment calculation.
 */
export interface QuarterlyEstimate {
  /** Quarter number (1-4) */
  quarter: 1 | 2 | 3 | 4;
  /** Due date for this quarterly payment */
  dueDate: Date;
  /** Period start date covered by this quarter */
  periodStart: Date;
  /** Period end date covered by this quarter */
  periodEnd: Date;
  /** Income tax still to pay for this quarter, after payments already made */
  federalPayment: number;
  /** State estimated tax payment for this quarter */
  statePayment: number;
  /** Self-employment tax portion for this quarter */
  selfEmploymentTaxPayment: number;
  /** Total payment due for this quarter (federal + state + SE) */
  totalPayment: number;
  /** Still to pay through this quarter, after payments already made */
  cumulativePayment: number;
  /** Whether this payment has passed its due date */
  isPastDue: boolean;
  /** Breakdown of quarterlyTax by component (federal, state, SE) */
  quarterlyTaxBreakdown: {
    federal: number;
    state: number;
    selfEmployment: number;
  };
}

/**
 * Result of safe harbor calculation per IRS rules.
 * Safe harbor protects taxpayers from underpayment penalties.
 */
export interface SafeHarborResult {
  /** 100% of prior year tax liability */
  priorYearTaxLiability: number;
  /** 90% of current year estimated tax liability */
  currentYearNinetyPercent: number;
  /** 110% of prior year (required for AGI > $150K / $75K MFS) */
  priorYearOneHundredTenPercent: number;
  /** Whether the high-income threshold applies (AGI > $150K) */
  isHighIncome: boolean;
  /** The safe harbor amount to use (minimum required to avoid penalty) */
  safeHarborAmount: number;
  /** The method that produced the lowest safe harbor amount */
  recommendedMethod: "prior_year_100" | "prior_year_110" | "current_year_90";
  /** Required quarterly payment based on safe harbor */
  quarterlyPaymentRequired: number;
}

/**
 * Estimated underpayment penalty, following the Form 2210 worksheet.
 */
export interface UnderpaymentPenalty {
  /** Whether an underpayment exists */
  hasUnderpayment: boolean;
  /** Federal tax for the year that estimated payments must cover */
  totalTaxOwed: number;
  /** Federal withholding plus estimated payments */
  totalPaymentsMade: number;
  /** Required annual payment (Form 2210 line 9) not covered by payments */
  underpaymentAmount: number;
  /** Rate in each of the four rate periods, in date order. Empty if no penalty */
  penaltyRates: number[];
  /** Estimated penalty amount */
  estimatedPenalty: number;
  /** Whether a penalty exception may apply */
  exceptionMayApply: boolean;
  /** Reason for possible exception */
  exceptionReason: string | null;
}

/**
 * A single entry in the quarterly payment schedule with
 * due dates and payment amounts.
 */
export interface PaymentScheduleEntry {
  /** Quarter number (1-4) */
  quarter: 1 | 2 | 3 | 4;
  /** Due date for payment */
  dueDate: Date;
  /** Label for the quarter (e.g., "Q1 (Jan-Mar)") */
  label: string;
  /** Income period covered */
  incomePeriod: string;
  /** Recommended federal estimated payment amount */
  federalPayment: number;
  /** Recommended state estimatedPayment amount */
  statePayment: number;
  /** Self-employment tax portion */
  selfEmploymentTaxPayment: number;
  /** Total recommended payment */
  totalPayment: number;
  /** Whether this quarter's payment is past due */
  isPastDue: boolean;
  /** Days until due date (negative if past due) */
  daysUntilDue: number;
  /** Payment voucher form number */
  federalVoucherForm: string;
}

// ============================================================================
// CONSTANTS
// ============================================================================

const TAX_DISCLAIMERS = [
  "Tax recommendations are for informational purposes only and do not constitute tax, legal, or financial advice.",
  "Consult a qualified tax professional before making any tax-related decisions.",
  "Tax laws change frequently. Recommendations are based on current law as of the analysis date.",
  "Individual circumstances vary. Results may differ based on your specific situation.",
  "Fynvita is not a registered tax advisor and does not provide professional tax preparation services.",
];

const AUDIT_ACTION_TYPES = {
  ANALYSIS_RUN: "analysis_run",
  RECOMMENDATION_GENERATED: "recommendation_generated",
  PROFILE_UPDATED: "profile_updated",
  QUARTERLY_ESTIMATE: "quarterly_estimate",
} as const;

// Form 2210 line 7: no penalty when less than this is due after withholding
const MINIMUM_TAX_FOR_PENALTY = 1000;

// Safe harbor AGI thresholds
const SAFE_HARBOR_HIGH_INCOME_THRESHOLD_JOINT = 150000;
const SAFE_HARBOR_HIGH_INCOME_THRESHOLD_MFS = 75000;

const present = (notes: (string | null)[]): string[] =>
  notes.filter((note): note is string => note !== null);

const roundToCents = (amount: number) => Math.round(amount * 100) / 100;

/** HSA money taken from pay before tax is also free of payroll tax (Pub. 969). */
const withPayrollHsa = (profile: TaxProfile, amount: number): TaxProfile => ({
  ...profile,
  ytdHsaContribution: profile.ytdHsaContribution + amount,
  w2Income: Math.max(0, profile.w2Income - amount),
});

/** A business expense lowers profit, so it lowers self-employment tax too. */
const withBusinessExpense = (
  profile: TaxProfile,
  amount: number,
): TaxProfile => ({
  ...profile,
  grossIncome: profile.grossIncome - amount,
  selfEmploymentIncome: profile.selfEmploymentIncome - amount,
});

// ============================================================================
// TAX OPTIMIZATION ENGINE CLASS
// ============================================================================

export class TaxOptimizationEngine {
  private taxCalculator: TaxBracketCalculator;
  private retirementOptimizer: RetirementAccountOptimizer;

  constructor() {
    this.taxCalculator = new TaxBracketCalculator();
    this.retirementOptimizer = new RetirementAccountOptimizer();
  }

  /**
   * Run complete tax optimization analysis
   */
  async analyzeAndRecommend(
    userId: string,
    profile: TaxProfile,
  ): Promise<TaxOptimizationResult> {
    const startTime = Date.now();

    // Step 1: Calculate current tax situation
    const currentProjection = this.taxCalculator.calculateTaxes(profile);

    // Step 2: Analyze retirement account opportunities
    const retirementAnalysis = this.retirementOptimizer.analyze(profile);

    // Step 3: Identify all tax-saving opportunities
    const opportunities = this.identifyOpportunities(
      profile,
      currentProjection,
    );

    // Step 4: Generate personalized recommendations
    const recommendations = await this.generateRecommendations(
      profile,
      opportunities,
      retirementAnalysis,
      currentProjection.federalBreakdown.marginalRate,
    );

    // Step 5: Calculate year-end actions
    const yearEndActions = this.getYearEndActions(profile, opportunities);

    // Step 6: Calculate totals
    const totalPotentialSavings = this.calculateCombinedSavings(
      profile,
      opportunities,
    );

    // Step 7: Asset location analysis
    const assetLocationAnalysis = this.analyzeAssetLocation(profile);

    // Step 8: Log audit trail (async, non-blocking)
    this.logAuditEvent(userId, AUDIT_ACTION_TYPES.ANALYSIS_RUN, {
      taxYear: profile.taxYear,
      analysisTimeMs: Date.now() - startTime,
      opportunitiesFound: opportunities.length,
      recommendationsGenerated: recommendations.length,
    }).catch(() => {}); // Silent fail for audit logging

    return {
      userId,
      taxYear: profile.taxYear,
      analyzedAt: new Date(),

      currentProjection: this.mapToTaxProjection(currentProjection, profile),

      opportunities,
      totalPotentialSavings,

      topRecommendations: recommendations.slice(0, 5),

      retirementContributionGap: retirementAnalysis.totalUnusedCapacity,
      suggestedMonthlyContribution:
        this.calculateSuggestedMonthlyContribution(retirementAnalysis),

      assetLocationScore: assetLocationAnalysis.score,
      assetLocationSuggestions: assetLocationAnalysis.suggestions,

      yearEndActions,
    };
  }

  /**
   * Identify all tax-saving opportunities
   */
  private identifyOpportunities(
    profile: TaxProfile,
    taxCalc: TaxCalculationResult,
  ): TaxSavingsOpportunity[] {
    const opportunities: TaxSavingsOpportunity[] = [];
    const figures = getFederalTaxFigures(profile.taxYear);
    const savingsFrom = (amount: number) =>
      this.taxCalculator.calculateContributionSavings(profile, amount)
        .federalSavings;

    // 1. 401(k) Contribution Opportunity
    const { total: max401k, beforeTax: maxBeforeTax } =
      getWorkplaceDeferralLimit(profile, figures);
    const remaining401k = max401k - profile.ytd401kContribution;
    if (remaining401k > 0) {
      opportunities.push({
        strategyCode: "MAX_401K",
        strategyName: "Maximize 401(k) Contributions",
        category: "retirement",
        currentContribution: profile.ytd401kContribution,
        maxContribution: max401k,
        remainingCapacity: remaining401k,
        potentialTaxSavings: savingsFrom(
          Math.max(0, maxBeforeTax - profile.ytd401kContribution),
        ),
        recommendedAction: `Increase 401(k) contributions by $${remaining401k.toLocaleString()}`,
        deadline: new Date(profile.taxYear, 11, 31),
        priority: remaining401k > 10000 ? "high" : "medium",
        steps: [
          "Log into your employer benefits portal",
          "Increase your contribution percentage",
          "Consider front-loading contributions if cash flow allows",
          ...present([getRothCatchUpNote(profile, figures)]),
        ],
        complexity: "easy",
        requiresProfessional: false,
      });
    }

    // 2. IRA Contribution Opportunity. The limit is shared with Roth IRA
    // contributions already made. Left out when none of it is deductible.
    const maxIra = getIraLimit(profile, figures);
    const remainingIra =
      maxIra - profile.ytdIraContribution - profile.ytdRothIraContribution;
    const modifiedAgi = this.taxCalculator.getModifiedAgi(profile);
    const deductibleIra = Math.min(
      remainingIra,
      getDeductibleIraLimit(profile, figures, modifiedAgi) -
        profile.ytdIraContribution,
    );
    if (deductibleIra > 0) {
      opportunities.push({
        strategyCode: "MAX_IRA",
        strategyName: "Maximize IRA Contributions",
        category: "retirement",
        currentContribution: profile.ytdIraContribution,
        maxContribution: maxIra,
        remainingCapacity: remainingIra,
        potentialTaxSavings: this.taxCalculator.calculateSavingsBetween(
          profile,
          {
            ...profile,
            ytdIraContribution: profile.ytdIraContribution + deductibleIra,
          },
        ).federalSavings,
        recommendedAction: `Contribute $${remainingIra.toLocaleString()} to your IRA`,
        deadline: new Date(profile.taxYear + 1, 3, 15), // April 15 of next year
        priority: "medium",
        steps: [
          "Open or access your IRA account",
          "Make a lump-sum or monthly contributions",
          ...present([
            deductibleIra < remainingIra
              ? `Only $${deductibleIra.toLocaleString()} of this is deductible, because you have a plan at work and your income is in the phase-out range`
              : null,
            getPlanAssumptionNote(profile, figures, modifiedAgi),
            getSpousalPayNote(profile, figures),
          ]),
          "Deadline is April 15 of the following year",
        ],
        complexity: "easy",
        requiresProfessional: false,
      });
    }

    // 3. HSA Opportunity (if eligible)
    if (profile.hasHdhp) {
      const hsaLimit = getHsaLimit(profile, figures);
      const remainingHsa = hsaLimit - profile.ytdHsaContribution;

      if (remainingHsa > 0) {
        const hsaSavings = this.calculateFederalAndPayrollSavings(
          profile,
          withPayrollHsa(profile, remainingHsa),
        );
        opportunities.push({
          strategyCode: "HSA_TRIPLE_TAX",
          strategyName: "HSA Triple Tax Advantage",
          category: "retirement",
          currentContribution: profile.ytdHsaContribution,
          maxContribution: hsaLimit,
          remainingCapacity: remainingHsa,
          potentialTaxSavings: hsaSavings,
          recommendedAction: `Contribute $${remainingHsa.toLocaleString()} to your HSA`,
          deadline: new Date(profile.taxYear + 1, 3, 15),
          priority: "high",
          steps: [
            getHsaCoverageNote(profile, figures),
            "Contribute through payroll for FICA tax savings",
            "Or make direct contributions and claim on tax return",
            "Keep receipts for future tax-free reimbursement",
          ],
          complexity: "easy",
          requiresProfessional: false,
        });
      }
    }

    // 4. Charitable Giving Opportunity
    // Giving only lowers tax once itemized deductions pass the standard
    // deduction, so the saving is worked out rather than assumed.
    const potentialDonation = Math.min(5000, profile.grossIncome * 0.05);
    const charitableSavings = this.calculateCharitableSavings(
      profile,
      taxCalc,
      potentialDonation,
    );
    if (
      profile.charitableDonations < profile.grossIncome * 0.1 &&
      charitableSavings > 0
    ) {
      opportunities.push({
        strategyCode: "CHARITABLE_BUNCHING",
        strategyName: "Charitable Contribution Bunching",
        category: "deduction",
        currentContribution: profile.charitableDonations,
        maxContribution: profile.grossIncome * 0.6, // 60% AGI limit
        remainingCapacity: potentialDonation,
        potentialTaxSavings: charitableSavings,
        recommendedAction: "Consider charitable donations before year-end",
        deadline: new Date(profile.taxYear, 11, 31),
        priority: "low",
        steps: [
          "Identify charities you want to support",
          "Consider bunching multiple years into one for itemization benefit",
          "Use a Donor Advised Fund for flexibility",
        ],
        complexity: "easy",
        requiresProfessional: false,
      });
    }

    // 5. Self-Employment Tax Strategies
    if (profile.isSelfEmployed && profile.selfEmploymentIncome > 0) {
      const sepLimit = calculateSepIraLimit(
        profile.selfEmploymentIncome,
        profile.w2Income,
        figures,
      );

      opportunities.push({
        strategyCode: "SEP_IRA",
        strategyName: "SEP IRA for Self-Employed",
        category: "retirement",
        currentContribution: 0,
        maxContribution: sepLimit,
        remainingCapacity: sepLimit,
        potentialTaxSavings: savingsFrom(sepLimit),
        recommendedAction: `Contribute up to $${sepLimit.toLocaleString()} to a SEP IRA`,
        deadline: new Date(profile.taxYear + 1, 3, 15),
        priority: "high",
        steps: [
          "Open a SEP IRA if you don't have one",
          "Subtract half of your self-employment tax from your net profit, then take 20%",
          "Contribute before tax filing deadline (including extensions)",
        ],
        complexity: "moderate",
        requiresProfessional: false,
      });

      // Home office deduction
      if (profile.homeOfficeSqft && profile.homeOfficeSqft > 0) {
        // The simplified method cannot turn a profit into a loss.
        const homeOfficeDeduction = Math.min(
          profile.homeOfficeSqft * 5,
          1500,
          profile.selfEmploymentIncome,
        );
        opportunities.push({
          strategyCode: "HOME_OFFICE",
          strategyName: "Home Office Deduction",
          category: "business",
          currentContribution: 0,
          maxContribution: 1500,
          remainingCapacity: homeOfficeDeduction,
          potentialTaxSavings: this.calculateFederalAndPayrollSavings(
            profile,
            withBusinessExpense(profile, homeOfficeDeduction),
          ),
          recommendedAction: "Claim home office deduction on Schedule C",
          priority: "medium",
          steps: [
            "Measure your home office space",
            "Use simplified method ($5/sq ft, max 300 sq ft)",
            "Or calculate actual expenses proportionally",
          ],
          complexity: "moderate",
          requiresProfessional: false,
        });
      }
    }

    // Sort by potential savings
    opportunities.sort((a, b) => b.potentialTaxSavings - a.potentialTaxSavings);

    return opportunities;
  }

  private calculateFederalAndPayrollSavings(
    current: TaxProfile,
    changed: TaxProfile,
  ): number {
    const { federalSavings, payrollSavings } =
      this.taxCalculator.calculateSavingsBetween(current, changed);
    return federalSavings + payrollSavings;
  }

  private calculateCharitableSavings(
    profile: TaxProfile,
    current: TaxCalculationResult,
    donation: number,
  ): number {
    const withDonation = this.taxCalculator.calculateTaxes({
      ...profile,
      charitableDonations: profile.charitableDonations + donation,
    });
    return current.federalTax - withDonation.federalTax;
  }

  /**
   * Saving from doing everything at once. Adding the separate savings together
   * counts the top bracket several times over, and misses that one step changes
   * another: a home office lowers the SEP limit, and money in a 401(k) or SEP
   * can end the IRA deduction.
   */
  private calculateCombinedSavings(
    profile: TaxProfile,
    opportunities: TaxSavingsOpportunity[],
  ): number {
    const figures = getFederalTaxFigures(profile.taxYear);
    const roomFor = (code: string) =>
      opportunities.find(({ strategyCode }) => strategyCode === code)
        ?.remainingCapacity ?? 0;

    const afterHomeOffice = withBusinessExpense(
      profile,
      roomFor("HOME_OFFICE"),
    );
    const sep =
      roomFor("SEP_IRA") > 0
        ? calculateSepIraLimit(
            afterHomeOffice.selfEmploymentIncome,
            profile.w2Income,
            figures,
          )
        : 0;
    const beforeTax401k = Math.max(
      0,
      getWorkplaceDeferralLimit(profile, figures).beforeTax -
        profile.ytd401kContribution,
    );
    // A SEP lowers income the same way and also counts as a plan at work.
    const afterPlans: TaxProfile = {
      ...withPayrollHsa(afterHomeOffice, roomFor("HSA_TRIPLE_TAX")),
      ytd401kContribution: profile.ytd401kContribution + beforeTax401k + sep,
      charitableDonations:
        profile.charitableDonations + roomFor("CHARITABLE_BUNCHING"),
    };
    const ira =
      roomFor("MAX_IRA") > 0
        ? Math.max(
            0,
            getIraLimit(afterPlans, figures) -
              profile.ytdIraContribution -
              profile.ytdRothIraContribution,
          )
        : 0;

    return this.calculateFederalAndPayrollSavings(profile, {
      ...afterPlans,
      ytdIraContribution: profile.ytdIraContribution + ira,
    });
  }

  /**
   * Generate personalized recommendations
   */
  private async generateRecommendations(
    profile: TaxProfile,
    opportunities: TaxSavingsOpportunity[],
    retirementAnalysis: RetirementOptimizationResult,
    marginalRate: number,
  ): Promise<TaxRecommendation[]> {
    const recommendations: TaxRecommendation[] = [];
    const now = new Date();
    const strategies = getTaxStrategies(profile.taxYear);

    // Convert opportunities to recommendations
    for (const opp of opportunities.slice(0, 10)) {
      const strategy = strategies.find((s) => s.code === opp.strategyCode);

      recommendations.push({
        id: crypto.randomUUID(),
        userId: profile.userId,
        taxYear: profile.taxYear,
        strategyId: opp.strategyCode,

        title: opp.strategyName,
        summary: opp.recommendedAction,
        description: strategy?.detailedExplanation || opp.recommendedAction,
        actionSteps: opp.steps.map((step, idx) => ({
          stepNumber: idx + 1,
          title: `Step ${idx + 1}`,
          description: step,
          isOptional: false,
        })),

        estimatedTaxSavings: opp.potentialTaxSavings,
        estimatedImplementationCost: 0,
        netBenefit: opp.potentialTaxSavings,
        confidenceLevel: 0.85,

        priority: this.mapPriority(opp.priority),
        deadline: opp.deadline,
        daysUntilDeadline: opp.deadline
          ? Math.ceil(
              (opp.deadline.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
            )
          : undefined,

        status: RecommendationStatus.PENDING,

        aiReasoning: this.generateAIReasoning(opp, profile, marginalRate),
        aiModelVersion: "tax-optimizer-v1.0",

        createdAt: now,
        updatedAt: now,
      });
    }

    // Add retirement-specific recommendations from retirement analyzer
    for (const rec of retirementAnalysis.recommendations) {
      if (rec.employerMatchMissed > 0) {
        recommendations.unshift({
          id: crypto.randomUUID(),
          userId: profile.userId,
          taxYear: profile.taxYear,
          strategyId: "EMPLOYER_MATCH",

          title: "Employer match not fully used",
          summary: `You're missing $${rec.employerMatchMissed.toLocaleString()} in employer 401(k) match!`,
          description:
            "Your employer offers matching contributions to your 401(k), but you're not contributing enough to get the full match. Check your plan document for the match formula and vesting rules.",
          actionSteps: [
            {
              stepNumber: 1,
              title: "Check Match",
              description: "Verify your employer match percentage",
              isOptional: false,
            },
            {
              stepNumber: 2,
              title: "Increase Contribution",
              description:
                "Increase your 401(k) contribution to at least the match threshold",
              isOptional: false,
            },
            {
              stepNumber: 3,
              title: "Confirm",
              description: "Verify the change in your next paycheck",
              isOptional: false,
            },
          ],

          estimatedTaxSavings: rec.employerMatchMissed,
          estimatedImplementationCost: 0,
          netBenefit: rec.employerMatchMissed,
          confidenceLevel: 0.99,

          priority: RecommendationPriority.CRITICAL,

          status: RecommendationStatus.PENDING,

          aiReasoning:
            "Your contributions are below the level your employer matches.",
          aiModelVersion: "tax-optimizer-v1.0",

          createdAt: now,
          updatedAt: now,
        });
      }
    }

    // Sort by priority and savings
    recommendations.sort((a, b) => {
      const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
      const aPriority = priorityOrder[a.priority] ?? 2;
      const bPriority = priorityOrder[b.priority] ?? 2;

      if (aPriority !== bPriority) return aPriority - bPriority;
      return (b.estimatedTaxSavings || 0) - (a.estimatedTaxSavings || 0);
    });

    return recommendations;
  }

  /**
   * Get year-end tax actions
   */
  private getYearEndActions(
    profile: TaxProfile,
    opportunities: TaxSavingsOpportunity[],
  ): TaxOptimizationResult["yearEndActions"] {
    const actions: TaxOptimizationResult["yearEndActions"] = [];
    const yearEnd = new Date(profile.taxYear, 11, 31);

    // Filter opportunities with year-end deadlines
    for (const opp of opportunities) {
      if (opp.deadline && opp.deadline <= yearEnd) {
        actions.push({
          action: opp.recommendedAction,
          deadline: opp.deadline,
          estimatedSavings: opp.potentialTaxSavings,
          priority: opp.priority,
        });
      }
    }

    // Add standard year-end reminders
    actions.push({
      action:
        "Review and rebalance investment portfolio for tax-loss harvesting opportunities",
      deadline: yearEnd,
      estimatedSavings: 0,
      priority: "medium",
    });

    actions.push({
      action: "Gather charitable donation receipts and documentation",
      deadline: yearEnd,
      estimatedSavings: 0,
      priority: "low",
    });

    return actions.sort((a, b) => a.deadline.getTime() - b.deadline.getTime());
  }

  /**
   * Analyze asset location optimization
   */
  private analyzeAssetLocation(profile: TaxProfile): {
    score: number | null;
    suggestions: string[];
  } {
    // A score describes how the user's own accounts are arranged. With no
    // accounts on file there is nothing to score.
    if (profile.accounts.length === 0) return { score: null, suggestions: [] };

    const suggestions: string[] = [];
    let score = 70; // Base score

    // Check if user has multiple account types
    const accountTypes = new Set(profile.accounts.map((a) => a.accountType));

    if (
      accountTypes.has(TaxAccountType.TRADITIONAL_401K) &&
      accountTypes.has(TaxAccountType.ROTH_IRA) &&
      accountTypes.has(TaxAccountType.TAXABLE_BROKERAGE)
    ) {
      score += 10;
      suggestions.push(
        "Good diversification across account types for tax-efficient asset location.",
      );
    } else {
      suggestions.push(
        "Consider diversifying across Traditional, Roth, and taxable accounts for optimal tax efficiency.",
      );
    }

    if (accountTypes.has(TaxAccountType.HSA)) {
      score += 10;
      suggestions.push(
        "HSA provides excellent asset location for long-term healthcare expenses.",
      );
    }

    // General suggestions
    suggestions.push(
      "Place high-growth assets in Roth accounts for tax-free growth.",
    );
    suggestions.push(
      "Keep bonds and REITs in tax-deferred accounts to avoid ordinary income taxes.",
    );
    suggestions.push("Hold tax-efficient index funds in taxable accounts.");

    return { score: Math.min(100, score), suggestions };
  }

  /**
   * Map TaxProjection from calculation result
   */
  private mapToTaxProjection(calc: TaxCalculationResult, profile: TaxProfile) {
    return {
      taxYear: profile.taxYear,
      filingStatus: profile.filingStatus,
      stateCode: profile.stateOfResidence,

      grossIncome: calc.grossIncome,
      adjustedGrossIncome: calc.adjustedGrossIncome,
      taxableIncome: calc.taxableIncome,

      federalIncomeTax: calc.federalTax,
      federalEffectiveRate: calc.federalBreakdown.effectiveRate,
      federalMarginalRate: calc.federalBreakdown.marginalRate,

      stateIncomeTax: calc.stateTax,
      stateEffectiveRate: calc.stateBreakdown?.effectiveRate || 0,
      stateMarginalRate: calc.stateBreakdown?.marginalRate || 0,

      socialSecurityTax: calc.fica.socialSecurityTax,
      medicareTax: calc.fica.medicareTax,
      additionalMedicareTax: calc.fica.additionalMedicareTax,
      selfEmploymentTax: calc.selfEmploymentTax,

      niit: calc.niit,
      amt: 0,

      childTaxCredit: 0,
      earnedIncomeCredit: 0,
      educationCredits: 0,
      otherCredits: 0,
      totalCredits: calc.totalCredits,

      totalFederalTax: calc.federalTax,
      totalStateTax: calc.stateTax,
      totalTax: calc.totalTax,
      effectiveRate: calc.effectiveRate,

      takeHomePay: calc.takeHomePay,
      monthlyTakeHome: calc.monthlyTakeHome,
    };
  }

  /**
   * Calculate suggested monthly contribution
   */
  private calculateSuggestedMonthlyContribution(
    retirementAnalysis: RetirementOptimizationResult,
  ): number {
    const monthsRemaining = Math.max(1, 12 - new Date().getMonth());
    return Math.ceil(retirementAnalysis.totalUnusedCapacity / monthsRemaining);
  }

  /**
   * Map priority string to enum
   */
  private mapPriority(priority: string): RecommendationPriority {
    switch (priority) {
      case "critical":
        return RecommendationPriority.CRITICAL;
      case "high":
        return RecommendationPriority.HIGH;
      case "medium":
        return RecommendationPriority.MEDIUM;
      case "low":
        return RecommendationPriority.LOW;
      default:
        return RecommendationPriority.MEDIUM;
    }
  }

  /**
   * Generate AI reasoning for recommendation
   */
  private generateAIReasoning(
    opp: TaxSavingsOpportunity,
    profile: TaxProfile,
    marginalRate: number,
  ): string {
    return (
      `Based on your ${(marginalRate * 100).toFixed(0)}% marginal tax rate and ${profile.filingStatus.replace("_", " ")} filing status, ` +
      `implementing this strategy could save you approximately $${opp.potentialTaxSavings.toLocaleString()} in taxes. ` +
      `This recommendation is ${opp.complexity} to implement and ${opp.requiresProfessional ? "may require" : "does not require"} professional assistance.`
    );
  }

  /**
   * Log audit event for compliance
   */
  private async logAuditEvent(
    userId: string,
    actionType: string,
    details: Record<string, unknown>,
  ): Promise<void> {
    try {
      // idor-audit: pk-owner-checked — INSERT writes `user_id` from the caller-supplied id; there is no prior row to filter on
      await supabase.from("tax_audit_log").insert({
        user_id: userId,
        action_type: actionType,
        entity_type: "tax_analysis",
        new_values: details,
        created_at: new Date().toISOString(),
      });
    } catch (_error) {
      // TaxOptimizationEngine error: Failed to log tax audit event
      void _error;
    }
  }

  // ==========================================================================
  // QUARTERLY ESTIMATED TAX METHODS (TAX-003)
  // ==========================================================================

  /**
   * Calculate quarterly estimated tax payments for the given tax year.
   *
   * Computes federal income tax, state income tax, and self-employment tax,
   * takes off withholding, and divides the rest into four equal installments.
   * Estimated payments already made pay the earliest installments first
   * (Instructions for Form 2210).
   *
   * @param profile       The user's tax profile for the current year
   * @param priorYearTax  Total tax liability from the prior year (for safe harbor)
   * @returns Array of 4 QuarterlyEstimate objects
   */
  calculateQuarterlyEstimatedTax(
    profile: TaxProfile,
    priorYearTax: number = 0,
  ): QuarterlyEstimate[] {
    const taxCalc = this.taxCalculator.calculateTaxes(profile);
    const now = new Date();

    // Safe harbor check: determine minimum required payment
    const safeHarbor = this.calculateSafeHarborAmount(
      profile,
      priorYearTax,
      taxCalc,
    );

    // Federal withholding covers income tax first, then self-employment tax.
    // It never pays state tax, and state withholding never pays federal tax.
    const federalTaxDue = Math.max(
      0,
      Math.max(
        taxCalc.federalTax + taxCalc.selfEmploymentTax,
        safeHarbor.safeHarborAmount,
      ) - profile.federalWithheld,
    );
    const federalInstallment = federalTaxDue / 4;
    const selfEmploymentInstallment =
      Math.min(taxCalc.selfEmploymentTax, federalTaxDue) / 4;
    const stateInstallment =
      Math.max(0, taxCalc.stateTax - profile.stateWithheld) / 4;

    // Get quarterly due dates
    const dueDates = this.getQuarterlyDueDates(profile.taxYear);

    // Quarter period boundaries
    const periodBoundaries: { start: Date; end: Date }[] = [
      {
        start: new Date(profile.taxYear, 0, 1),
        end: new Date(profile.taxYear, 2, 31),
      },
      {
        start: new Date(profile.taxYear, 3, 1),
        end: new Date(profile.taxYear, 4, 31),
      },
      {
        start: new Date(profile.taxYear, 5, 1),
        end: new Date(profile.taxYear, 7, 31),
      },
      {
        start: new Date(profile.taxYear, 8, 1),
        end: new Date(profile.taxYear, 11, 31),
      },
    ];

    const quarters: QuarterlyEstimate[] = [];
    let unusedPayments = profile.estimatedPayments;
    let cumulativePayment = 0;

    for (let i = 0; i < 4; i++) {
      const quarterNum = (i + 1) as 1 | 2 | 3 | 4;
      const paid = Math.min(unusedPayments, federalInstallment);
      unusedPayments -= paid;
      const federalLeft = federalInstallment - paid;
      const selfEmploymentLeft = Math.min(
        selfEmploymentInstallment,
        federalLeft,
      );
      const totalPayment = federalLeft + stateInstallment;
      cumulativePayment += totalPayment;

      const roundedFederal = roundToCents(federalLeft - selfEmploymentLeft);
      const roundedState = roundToCents(stateInstallment);
      const roundedSE = roundToCents(selfEmploymentLeft);

      quarters.push({
        quarter: quarterNum,
        dueDate: dueDates[i],
        periodStart: periodBoundaries[i].start,
        periodEnd: periodBoundaries[i].end,
        federalPayment: roundedFederal,
        statePayment: roundedState,
        selfEmploymentTaxPayment: roundedSE,
        totalPayment: roundToCents(totalPayment),
        cumulativePayment: roundToCents(cumulativePayment),
        isPastDue: now > dueDates[i],
        quarterlyTaxBreakdown: {
          federal: roundedFederal,
          state: roundedState,
          selfEmployment: roundedSE,
        },
      });
    }

    return quarters;
  }

  /**
   * Calculate the IRS safe harbor amount to avoid underpayment penalties.
   *
   * IRS safe harbor rules:
   * - Pay at least 90% of current year tax, OR
   * - Pay 100% of prior year tax (110% if AGI > $150K, or $75K if MFS)
   * The taxpayer must meet EITHER threshold to be penalty-free.
   *
   * @param profile        The user's current year tax profile
   * @param priorYearTax   Total tax liability from the prior tax year
   * @param currentCalc    Optional pre-computed current year tax calculation
   * @returns SafeHarborResult with amounts and recommended method
   */
  calculateSafeHarborAmount(
    profile: TaxProfile,
    priorYearTax: number = 0,
    currentCalc?: TaxCalculationResult,
  ): SafeHarborResult {
    // Calculate current year tax if not provided
    const taxCalc = currentCalc ?? this.taxCalculator.calculateTaxes(profile);

    // 90% of current year estimated tax (Form 2210 line 5)
    const currentYearNinetyPercent = this.getForm2210Tax(taxCalc) * 0.9;

    // Determine if high-income threshold applies
    const highIncomeThreshold =
      profile.filingStatus === FilingStatus.MARRIED_FILING_SEPARATELY
        ? SAFE_HARBOR_HIGH_INCOME_THRESHOLD_MFS
        : SAFE_HARBOR_HIGH_INCOME_THRESHOLD_JOINT;

    const agi = taxCalc.adjustedGrossIncome;
    const isHighIncome = agi > highIncomeThreshold;

    // 100% of prior year tax (or 110% for high income)
    const priorYearTaxLiability = priorYearTax;
    const priorYearOneHundredTenPercent = priorYearTax * 1.1;

    // Determine the applicable prior year threshold
    const applicablePriorYearAmount = isHighIncome
      ? priorYearOneHundredTenPercent
      : priorYearTaxLiability;

    // Safe harbor is the SMALLER of: 90% current year OR applicable prior year amount
    // (taxpayer needs to meet only ONE of the two thresholds)
    let safeHarborAmount: number;
    let recommendedMethod: SafeHarborResult["recommendedMethod"];

    if (priorYearTax <= 0) {
      // No prior year tax data available — use 90% of current year
      safeHarborAmount = currentYearNinetyPercent;
      recommendedMethod = "current_year_90";
    } else if (currentYearNinetyPercent <= applicablePriorYearAmount) {
      safeHarborAmount = currentYearNinetyPercent;
      recommendedMethod = "current_year_90";
    } else {
      safeHarborAmount = applicablePriorYearAmount;
      recommendedMethod = isHighIncome ? "prior_year_110" : "prior_year_100";
    }

    return {
      priorYearTaxLiability,
      currentYearNinetyPercent:
        Math.round(currentYearNinetyPercent * 100) / 100,
      priorYearOneHundredTenPercent:
        Math.round(priorYearOneHundredTenPercent * 100) / 100,
      isHighIncome,
      safeHarborAmount: Math.round(safeHarborAmount * 100) / 100,
      recommendedMethod,
      quarterlyPaymentRequired: Math.round((safeHarborAmount / 4) * 100) / 100,
    };
  }

  /**
   * Estimate the underpayment penalty with the Form 2210 worksheet.
   *
   * Nobody gives this function payment dates, so it assumes all payments,
   * withholding included, were spread evenly over the four due dates and that
   * the rest was paid on April 15. The IRS treats withholding the same way
   * unless the taxpayer elects otherwise.
   *
   * @param profile          The user's tax profile
   * @param priorYearTax     Prior year total tax liability
   * @param paymentsMade     Estimated payments not already in the profile
   * @param penaltyRate      One annual rate to use instead of the published ones
   * @returns UnderpaymentPenalty with penalty estimate and exception info
   * @throws TaxFigureUnavailableError when a penalty is due and the IRS has not
   * published every rate it needs
   */
  estimateUnderpaymentPenalty(
    profile: TaxProfile,
    priorYearTax: number = 0,
    paymentsMade: number = 0,
    penaltyRate?: number,
  ): UnderpaymentPenalty {
    const taxCalc = this.taxCalculator.calculateTaxes(profile);
    const totalTaxOwed = this.getForm2210Tax(taxCalc);
    const totalPaymentsMade =
      profile.federalWithheld + profile.estimatedPayments + paymentsMade;
    const { safeHarborAmount } = this.calculateSafeHarborAmount(
      profile,
      priorYearTax,
      taxCalc,
    );
    const underpaymentAmount = Math.max(
      0,
      safeHarborAmount - totalPaymentsMade,
    );

    let exceptionReason: string | null = null;
    if (totalTaxOwed - profile.federalWithheld < MINIMUM_TAX_FOR_PENALTY) {
      exceptionReason =
        "Tax owed after withholding is less than $1,000. No penalty applies.";
    } else if (underpaymentAmount === 0) {
      exceptionReason =
        "Payments meet safe harbor threshold. No penalty applies.";
    }

    const exceptionMayApply = exceptionReason !== null;
    const { penalty, rates } = exceptionMayApply
      ? { penalty: 0, rates: [] }
      : calculateInstallmentPenalty(
          profile.taxYear,
          underpaymentAmount / 4,
          penaltyRate,
        );

    return {
      hasUnderpayment: !exceptionMayApply,
      totalTaxOwed: Math.round(totalTaxOwed * 100) / 100,
      totalPaymentsMade: Math.round(totalPaymentsMade * 100) / 100,
      underpaymentAmount: Math.round(underpaymentAmount * 100) / 100,
      penaltyRates: rates,
      estimatedPenalty: Math.round(penalty * 100) / 100,
      exceptionMayApply,
      exceptionReason,
    };
  }

  /**
   * Get the full quarterly payment schedule with due dates, amounts,
   * and status information for each quarter.
   *
   * @param profile       The user's tax profile
   * @param priorYearTax  Prior year total tax liability (for safe harbor)
   * @returns Array of 4 PaymentScheduleEntry objects with complete details
   */
  getQuarterlyPaymentSchedule(
    profile: TaxProfile,
    priorYearTax: number = 0,
  ): PaymentScheduleEntry[] {
    const estimates = this.calculateQuarterlyEstimatedTax(
      profile,
      priorYearTax,
    );
    const now = new Date();

    const quarterLabels = [
      "Q1 (Jan-Mar)",
      "Q2 (Apr-May)",
      "Q3 (Jun-Aug)",
      "Q4 (Sep-Dec)",
    ];

    const incomePeriods = [
      "January 1 – March 31",
      "April 1 – May 31",
      "June 1 – August 31",
      "September 1 – December 31",
    ];

    const voucherForms = [
      "1040-ES (Voucher 1)",
      "1040-ES (Voucher 2)",
      "1040-ES (Voucher 3)",
      "1040-ES (Voucher 4)",
    ];

    return estimates.map((estimate, idx) => {
      const daysUntilDue = Math.ceil(
        (estimate.dueDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
      );

      return {
        quarter: estimate.quarter,
        dueDate: estimate.dueDate,
        label: quarterLabels[idx],
        incomePeriod: incomePeriods[idx],
        federalPayment: estimate.federalPayment,
        statePayment: estimate.statePayment,
        selfEmploymentTaxPayment: estimate.selfEmploymentTaxPayment,
        totalPayment: estimate.totalPayment,
        isPastDue: estimate.isPastDue,
        daysUntilDue,
        federalVoucherForm: voucherForms[idx],
      };
    });
  }

  // ==========================================================================
  // QUARTERLY TAX PRIVATE HELPERS
  // ==========================================================================

  /**
   * Form 2210 line 4: income tax plus self-employment tax, Additional Medicare
   * Tax and net investment income tax. State tax and the Social Security and
   * Medicare taken from wages are not part of it.
   */
  private getForm2210Tax(taxCalc: TaxCalculationResult): number {
    return (
      taxCalc.federalTax +
      taxCalc.selfEmploymentTax +
      taxCalc.fica.additionalMedicareTax
    );
  }

  /**
   * The four estimated tax due dates, moved off weekends and holidays.
   */
  private getQuarterlyDueDates(taxYear: number): Date[] {
    return getEstimatedTaxDueDates(taxYear).map(({ date }) => {
      const [year, month, day] = date.split("-").map(Number);
      return new Date(year, month - 1, day);
    });
  }

  /**
   * Get standard disclaimers
   */
  getDisclaimers(): string[] {
    return [...TAX_DISCLAIMERS];
  }
}

// Export singleton
export const taxOptimizationEngine = new TaxOptimizationEngine();
