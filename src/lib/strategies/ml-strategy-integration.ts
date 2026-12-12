/**
 * ML Strategy Integration
 *
 * Bridges the 28 credit repair strategies with ML prediction models
 * for intelligent, data-driven strategy recommendations.
 *
 * Features:
 * - ML-enhanced strategy scoring
 * - Feature extraction from credit items
 * - Applicability filtering
 * - Timeline estimation
 *
 * No success probability or expected score gain is produced. Both were built
 * from per-strategy success rates that had no outcome data behind them (G-010).
 */

import { Strategy } from "@/types/student-loan";
import { ADVANCED_STRATEGIES } from "./index";
import { MLPredictionModels } from "../ml-prediction-models";

// Types
export interface CreditItem {
  type:
    | "collection"
    | "account"
    | "inquiry"
    | "public_record"
    | "late_payment"
    | "charge_off";
  description: string;
  amount?: number;
  date: string;
  bureau: "experian" | "equifax" | "transunion";
  status: string;
  accountType?: string;
  creditorName?: string;
  age?: number; // Age in months
  date_reported?: string;
  created_at?: string;
  balance?: number;
  has_documentation?: boolean;
}

export interface StrategyPrerequisites {
  minItemAgeMonths?: number;
  maxItemAgeMonths?: number;
  minBalance?: number;
  requiresDocumentation?: boolean;
}

export interface UserProfile {
  creditScore: number;
  accountAge: number; // Average age in months
  paymentHistory: number; // Percentage of on-time payments
  utilization: number; // Credit utilization percentage
  totalAccounts: number;
  negativeItems: number;
  inquiries: number;
}

export interface StrategyRecommendation {
  strategy: Strategy;
  score: number; // 0-100
  estimatedTimeline: string;
  requiredActions: string[];
  legalBasis: string;
  reasoning: string;
  confidence: number; // ML confidence 0-1
}

export interface FeatureVector {
  // Credit item features
  itemAge: number;
  itemAmount: number;
  itemType: string;

  // User profile features
  creditScore: number;
  accountAge: number;
  paymentHistory: number;
  utilization: number;

  // Strategy features
  strategyPriority: number;
  strategyTier: number;

  // Contextual features
  previousAttempts: number;
  bureauType: string;
}

/**
 * ML Strategy Integration Service
 */
class MLStrategyIntegration {
  private mlModels: MLPredictionModels;

  constructor() {
    this.mlModels = new MLPredictionModels();
  }

  /**
   * Main recommendation engine
   * Returns top 5 strategies ranked by ML-enhanced scoring
   */
  async recommendStrategies(
    creditItem: CreditItem,
    userProfile: UserProfile,
    previousAttempts: string[] = [],
  ): Promise<StrategyRecommendation[]> {
    try {
      // 1. Filter applicable strategies
      const applicableStrategies = this.filterApplicableStrategies(
        ADVANCED_STRATEGIES,
        creditItem,
      );

      // 2. Remove previously attempted strategies
      const availableStrategies = applicableStrategies.filter(
        (s) => !previousAttempts.includes(s.id),
      );

      if (availableStrategies.length === 0) {
        throw new Error("No applicable strategies available");
      }

      // 3. Score each strategy using ML + rules
      const recommendations: StrategyRecommendation[] = [];

      for (const strategy of availableStrategies) {
        const recommendation = await this.scoreStrategy(
          strategy,
          creditItem,
          userProfile,
          previousAttempts.length,
        );
        recommendations.push(recommendation);
      }

      // 4. Catalogue priority order (1 = first), top 5. Every term of the
      // composite score except the tier bonus is the same for all strategies
      // on one item, so this is the order the score has always produced.
      recommendations.sort(
        (a, b) => a.strategy.priority - b.strategy.priority,
      );
      return recommendations.slice(0, 5);
    } catch (error) {
      // MLStrategyIntegration error: Error recommending strategies
      throw error;
    }
  }

  /**
   * Score a single strategy using ML + rule-based approach
   */
  private async scoreStrategy(
    strategy: Strategy,
    creditItem: CreditItem,
    userProfile: UserProfile,
    previousAttemptsCount: number,
  ): Promise<StrategyRecommendation> {
    // Extract features
    const features = this.extractFeatures(
      creditItem,
      userProfile,
      strategy,
      previousAttemptsCount,
    );

    // Get ML prediction for dispute success
    const mlPrediction = await this.mlModels.predictCreditRepairSuccess({
      creditScore: userProfile.creditScore,
      accountAge: userProfile.accountAge,
      paymentHistory: userProfile.paymentHistory,
      utilization: userProfile.utilization,
      itemType: creditItem.type,
      itemAge: this.calculateItemAge(creditItem.date),
      itemAmount: creditItem.amount || 0,
      previousDisputes: previousAttemptsCount,
      bureauType: creditItem.bureau,
    });

    // Calculate composite score (0-100). There is no per-strategy success-rate
    // term: those rates had no outcome data behind them (G-010).
    const mlScore = mlPrediction.probability * 100; // 0-100
    const confidenceBonus = mlPrediction.confidence * 10; // 0-10
    const tierBonus = (5 - strategy.tier) * 5; // 0-20 (higher tier = higher bonus)
    const attemptPenalty = previousAttemptsCount * 5; // -5 per previous attempt

    const compositeScore = Math.max(
      0,
      Math.min(
        100,
        mlScore * 0.3 +
          confidenceBonus +
          tierBonus -
          attemptPenalty,
      ),
    );

    const utilizationAdjustment =
      (100 - Math.min(features.utilization, 100)) * 0.05;
    const repetitionPenalty = features.previousAttempts * 2;
    const finalScore = Math.max(
      0,
      Math.min(100, compositeScore + utilizationAdjustment - repetitionPenalty),
    );

    // Estimate timeline
    const estimatedTimeline = this.estimateTimeline(strategy, creditItem);

    // Generate required actions
    const requiredActions = this.generateRequiredActions(strategy, creditItem);

    // Generate reasoning
    const reasoning = this.generateReasoning(strategy, creditItem);

    return {
      strategy,
      score: finalScore,
      estimatedTimeline,
      requiredActions,
      legalBasis: strategy.legal_basis,
      reasoning,
      confidence: mlPrediction.confidence,
    };
  }

  /**
   * Extract features for ML model
   */
  private extractFeatures(
    creditItem: CreditItem,
    userProfile: UserProfile,
    strategy: Strategy,
    previousAttempts: number,
  ): FeatureVector {
    return {
      itemAge: this.calculateItemAge(creditItem.date),
      itemAmount: creditItem.amount || 0,
      itemType: creditItem.type,
      creditScore: userProfile.creditScore,
      accountAge: userProfile.accountAge,
      paymentHistory: userProfile.paymentHistory,
      utilization: userProfile.utilization,
      strategyPriority: strategy.priority,
      strategyTier: strategy.tier,
      previousAttempts,
      bureauType: creditItem.bureau,
    };
  }

  /**
   * Filter strategies by applicability to credit item
   */
  private filterApplicableStrategies(
    strategies: Strategy[],
    creditItem: CreditItem,
  ): Strategy[] {
    return strategies.filter((strategy) => {
      // Check if strategy targets this item type
      const targetsItemType = strategy.target_items.includes(creditItem.type);

      // Check if strategy is active
      const isActive = strategy.is_active;

      // Check prerequisites based on credit item properties
      const meetsPrerequisites = this.checkStrategyPrerequisites(
        strategy,
        creditItem,
      );

      return targetsItemType && isActive && meetsPrerequisites;
    });
  }

  /**
   * Check if credit item meets strategy prerequisites
   */
  private checkStrategyPrerequisites(
    strategy: Strategy,
    creditItem: CreditItem,
  ): boolean {
    // prerequisites may be a string[] or an object with specific fields
    const prereqs = strategy.prerequisites as unknown as
      | StrategyPrerequisites
      | string[]
      | undefined;
    if (!prereqs || Array.isArray(prereqs)) {
      return true; // No structured prerequisites to check
    }

    // Check minimum item age requirements
    if (prereqs.minItemAgeMonths) {
      const itemAge = this.calculateItemAge(
        creditItem.date_reported || creditItem.created_at || "",
      );
      if (itemAge < prereqs.minItemAgeMonths) {
        return false;
      }
    }

    // Check maximum item age requirements
    if (prereqs.maxItemAgeMonths) {
      const itemAge = this.calculateItemAge(
        creditItem.date_reported || creditItem.created_at || "",
      );
      if (itemAge > prereqs.maxItemAgeMonths) {
        return false;
      }
    }

    // Check balance threshold for collection strategies
    if (prereqs.minBalance && creditItem.balance) {
      if (creditItem.balance < prereqs.minBalance) {
        return false;
      }
    }

    // Check if item has required documentation
    if (prereqs.requiresDocumentation && !creditItem.has_documentation) {
      return false;
    }

    return true;
  }

  /**
   * Calculate item age in months
   */
  private calculateItemAge(dateString: string): number {
    const itemDate = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - itemDate.getTime();
    const diffMonths = diffMs / (1000 * 60 * 60 * 24 * 30);
    return Math.floor(diffMonths);
  }

  /**
   * Estimate timeline for strategy execution
   */
  private estimateTimeline(strategy: Strategy, creditItem: CreditItem): string {
    // Base timeline by tier
    const baseTimeline =
      {
        1: "30-45 days",
        2: "45-60 days",
        3: "60-90 days",
        4: "90-120 days",
      }[strategy.tier] || "60-90 days";

    // Adjust for item type
    if (creditItem.type === "inquiry") {
      return "15-30 days"; // Inquiries are faster
    }

    if (creditItem.type === "public_record") {
      return "90-180 days"; // Public records take longer
    }

    return baseTimeline;
  }

  /**
   * Generate required actions for strategy
   */
  private generateRequiredActions(
    strategy: Strategy,
    creditItem: CreditItem,
  ): string[] {
    const actions: string[] = [];

    // Add strategy-specific tactics
    actions.push(...strategy.key_tactics);

    // Add item-specific actions
    if (creditItem.type === "collection") {
      actions.push("Request debt validation");
      actions.push("Verify original creditor");
    }

    if (creditItem.type === "inquiry") {
      actions.push("Identify unauthorized inquiry");
      actions.push("Submit inquiry dispute letter");
    }

    return actions;
  }

  /**
   * Generate reasoning for recommendation. States the legal basis and fit;
   * no success figure is claimed (G-010).
   */
  private generateReasoning(
    strategy: Strategy,
    creditItem: CreditItem,
  ): string {
    return (
      `Applies to ${creditItem.type} items. ` +
      `Legal basis: ${strategy.legal_basis}. ` +
      `Recommended for ${strategy.target_items.join(", ")} items.`
    );
  }
}

// Export singleton instance
export const mlStrategyIntegration = new MLStrategyIntegration();
export default mlStrategyIntegration;
