/**
 * MSW Request Handlers
 *
 * Mock API responses for all AI-powered endpoints
 */

import { rest } from "msw";

const BASE_URL = "http://localhost";

export const handlers = [
  // 1. Financial Dashboard - AI Insights
  rest.get(`${BASE_URL}/api/financial/ai-insights`, (req, res, ctx) => {
    return res(
      ctx.json({
        data: {
          insights: [
            {
              id: "1",
              type: "warning",
              title: "High Dining Expenses",
              description: "Your dining expenses are 45% above average",
              impact: "medium",
              actionable: true,
              actionLabel: "View Details",
            },
          ],
          predictions: [
            {
              metric: "Monthly Savings",
              currentValue: 1200,
              predictedValue: 1650,
              timeframe: "3 months",
              confidence: 82,
              trend: "up",
            },
          ],
          healthScore: 78,
          healthTrend: "improving",
          topRecommendation: "Optimize Subscriptions",
        },
      }),
    );
  }),

  // 2. Budget Management - AI Budget Optimizer
  rest.get(`${BASE_URL}/api/financial/budget/ai-optimize`, (req, res, ctx) => {
    return res(
      ctx.json({
        data: {
          optimizationScore: 82,
          currentBudget: {
            income: 5000,
            expenses: 4200,
            savings: 800,
          },
          optimizedBudget: {
            income: 5000,
            expenses: 3800,
            savings: 1200,
          },
          categoryOptimizations: [
            {
              category: "Dining",
              current: 600,
              recommended: 400,
              savings: 200,
              difficulty: "medium",
              priority: "high",
            },
          ],
          savingsOpportunities: [
            {
              title: "Reduce dining expenses",
              amount: 200,
              confidence: 88,
            },
          ],
        },
      }),
    );
  }),

  // 2b. Budget Recommendations (used by AIBudgetOptimizer component)
  rest.get(
    `${BASE_URL}/api/financial/budgets/recommendations`,
    (req, res, ctx) => {
      return res(
        ctx.json({
          data: [
            {
              id: "1",
              category: "Dining",
              currentAmount: 600,
              suggestedAmount: 400,
              reason: "Your dining expenses are 50% above average",
              potentialSavings: 200,
              impact: "high",
            },
            {
              id: "2",
              category: "Shopping",
              currentAmount: 500,
              suggestedAmount: 350,
              reason: "Reduce non-essential shopping",
              potentialSavings: 150,
              impact: "medium",
            },
          ],
        }),
      );
    },
  ),

  // 3. Goals Management - AI Goals Optimizer (used by AIGoalsOptimizer component)
  // Mirrors the route. No `probability`, `confidence` or `riskFactors`: those
  // need a model of income stability the system does not have. Dates here are
  // arithmetic on the contribution the user actually configured.
  rest.get(`${BASE_URL}/api/financial/goals/optimizations`, (req, res, ctx) => {
    return res(
      ctx.json({
        success: true,
        data: {
          autoSaveEnabled: true,
          totalAutoSavings: 450,
          autoSaveRules: [
            {
              id: "goal-1",
              name: "Emergency Fund",
              linkedGoalId: "goal-1",
              linkedGoalName: "Emergency Fund",
              monthlyAmount: 200,
            },
            {
              id: "goal-2",
              name: "Vacation Fund",
              linkedGoalId: "goal-2",
              linkedGoalName: "Vacation Fund",
              monthlyAmount: 250,
            },
          ],
          optimizations: [
            {
              goalId: "goal-1",
              goalName: "Emergency Fund",
              currentContribution: 200,
              requiredContribution: 320,
              projectedCompletion: "2028-03-01T00:00:00.000Z",
              targetDate: "2027-06-01T00:00:00.000Z",
              monthsAtCurrentRate: 18,
              monthsBehind: 9,
            },
            {
              goalId: "goal-2",
              goalName: "Vacation Fund",
              currentContribution: 250,
              requiredContribution: 200,
              projectedCompletion: "2027-01-01T00:00:00.000Z",
              targetDate: "2027-04-01T00:00:00.000Z",
              monthsAtCurrentRate: 4,
              monthsBehind: -3,
            },
          ],
          behindSchedule: [
            {
              goalId: "goal-1",
              goalName: "Emergency Fund",
              monthsBehind: 9,
              requiredContribution: 320,
            },
          ],
        },
        _meta: {
          goalsAnalyzed: 2,
          dataSourcesUsed: ["financial_goals"],
          unsupportedFields: ["probability", "confidence", "riskFactors"],
        },
      }),
    );
  }),

  // 3b. Goals Management - Legacy endpoint (for backward compatibility)
  rest.get(`${BASE_URL}/api/financial/goals/ai-optimize`, (req, res, ctx) => {
    return res(
      ctx.json({
        data: {
          optimizationScore: 85,
          goals: [
            {
              id: "1",
              name: "Emergency Fund",
              targetAmount: 10000,
              currentAmount: 5000,
              targetDate: "2025-12-31",
              onTrack: true,
              confidence: 92,
            },
          ],
          recommendations: [
            {
              goalId: "1",
              title: "Increase monthly contribution",
              description: "Increase from $400 to $500/month",
              impact: "Reach goal 2 months earlier",
              priority: "medium",
            },
          ],
        },
      }),
    );
  }),

  // 4. Spending Analysis - AI Spending Insights
  rest.get(
    `${BASE_URL}/api/financial/spending/ai-insights`,
    (req, res, ctx) => {
      return res(
        ctx.json({
          data: {
            spendingScore: 72,
            anomalyScore: 72,
            totalPotentialSavings: 450,
            patterns: [
              {
                category: "Dining",
                currentSpending: 600,
                averageSpending: 400,
                trend: "increasing",
                percentChange: 25,
                recommendation:
                  "Consider reducing dining expenses by cooking at home more often",
                potentialSavings: 200,
                confidence: 85,
              },
            ],
            anomalies: [
              {
                id: "1",
                type: "unusual_large",
                severity: "medium",
                description: "Unusual spending spike in Shopping category",
                amount: 450,
                expectedAmount: 200,
                category: "Shopping",
                merchant: "Amazon",
                date: "2025-12-15",
                actionable: true,
              },
            ],
            predictions: [
              {
                metric: "Monthly Spending",
                currentValue: 3200,
                predictedValue: 2950,
                timeframe: "3 months",
                confidence: 78,
                trend: "down",
              },
            ],
            recommendations: [
              {
                id: "1",
                title: "Set dining budget",
                description: "Limit dining to $400/month",
                category: "Dining",
                currentAmount: 600,
                targetAmount: 400,
                monthlySavings: 200,
                difficulty: "medium",
                impact: "high",
              },
            ],
            categoryInsights: [
              {
                category: "Dining",
                currentSpending: 600,
                averageSpending: 400,
                trend: "increasing",
                percentChange: 25,
                recommendation:
                  "Consider reducing dining expenses by cooking at home more often",
                potentialSavings: 200,
              },
            ],
            reductionRecommendations: [
              {
                id: "1",
                title: "Set dining budget",
                description: "Limit dining to $400/month",
                category: "Dining",
                currentAmount: 600,
                targetAmount: 400,
                monthlySavings: 200,
                difficulty: "medium",
                impact: "high",
              },
            ],
          },
        }),
      );
    },
  ),

  // 5. Bills Management - real recurring bills (used by AIBillsOptimizer).
  //    The previous fixture carried estimatedSavings, successProbability,
  //    usageScore, lastUsed and keep/cancel recommendations — it encoded the
  //    fabrication the route has since dropped.
  rest.get(`${BASE_URL}/api/financial/bills/optimizations`, (req, res, ctx) => {
    return res(
      ctx.json({
        success: true,
        data: {
          bills: [
            {
              id: "bill-1",
              name: "Internet Service",
              category: "utilities",
              provider: "Example ISP",
              amount: 89.99,
              frequency: "monthly",
              monthlyAmount: 89.99,
              dueDay: 1,
              isVariable: false,
            },
            {
              id: "bill-2",
              name: "Electricity",
              category: "utilities",
              provider: "Example Power",
              amount: 140,
              frequency: "monthly",
              monthlyAmount: 140,
              dueDay: 1,
              isVariable: true,
            },
            {
              id: "bill-3",
              name: "Car Insurance",
              category: "insurance",
              provider: "Example Mutual",
              amount: 495,
              frequency: "quarterly",
              monthlyAmount: 165,
              dueDay: 18,
              isVariable: false,
            },
          ],
          monthlyTotal: 394.99,
          byCategory: [
            { category: "utilities", monthlyAmount: 229.99, billCount: 2 },
            { category: "insurance", monthlyAmount: 165, billCount: 1 },
          ],
          dueDateClusters: [
            {
              dayOfMonth: 1,
              billCount: 2,
              monthlyAmount: 229.99,
              billNames: ["Internet Service", "Electricity"],
            },
          ],
          amountIncreases: [
            {
              id: "bill-2",
              name: "Electricity",
              averageAmount: 120,
              lastPaidAmount: 140,
              increase: 20,
              increasePercent: 16.7,
            },
          ],
          variableBills: [
            {
              id: "bill-2",
              name: "Electricity",
              category: "utilities",
              provider: "Example Power",
              amount: 140,
              frequency: "monthly",
              monthlyAmount: 140,
              dueDay: 1,
              isVariable: true,
            },
          ],
          negotiation: {
            attempts: 3,
            successes: 2,
            successRate: 66.7,
            totalMonthlySaved: 35,
          },
        },
        _meta: {
          billsAnalyzed: 3,
          unreadableFrequencyCount: 0,
          negotiationsRecorded: 3,
          dataSourcesUsed: ["recurring_bills", "bill_negotiation_outcomes"],
          unsupportedFields: [
            "estimatedSavings",
            "savingsPercentage",
            "successProbability",
            "bestTimeToCall",
            "tips",
            "usageScore",
            "lastUsed",
            "recommendation",
            "alternativeSuggestion",
          ],
        },
      }),
    );
  }),

  // 5b. Bills Management - Legacy endpoint (for backward compatibility)
  rest.get(`${BASE_URL}/api/financial/bills/ai-optimize`, (req, res, ctx) => {
    return res(
      ctx.json({
        data: {
          optimizationScore: 88,
          totalMonthlySavings: 145,
          bills: [
            {
              id: "1",
              name: "Internet",
              amount: 89,
              dueDate: "2025-01-05",
              category: "Utilities",
              potentialSavings: 25,
            },
          ],
          savingsOpportunities: [
            {
              billId: "1",
              title: "Switch to cheaper plan",
              savings: 25,
              difficulty: "easy",
              confidence: 90,
            },
          ],
        },
      }),
    );
  }),

  // 6. Credit Monitoring - AI Credit Insights
  // Mirrors what the route actually returns. `predictions` is empty: a future
  // credit score cannot be computed from an account snapshot, so the server
  // sends none and declares the field unsupported. A handler that kept sending
  // predicted scores would let component tests pass against a contract nothing
  // honours.
  rest.get(`${BASE_URL}/api/financial/credit/ai-insights`, (req, res, ctx) => {
    return res(
      ctx.json({
        success: true,
        data: {
          overallHealthScore: 65,
          predictions: [],
          factorAnalysis: [
            {
              factor: "Payment history",
              currentImpact: "negative",
              impactScore: -35,
              description: "75% of reported payment periods were on time.",
              recommendation:
                "Bringing every account current is the single largest factor available to you.",
              measured: 75,
              unit: "percent",
            },
            {
              factor: "Amounts owed",
              currentImpact: "negative",
              impactScore: -30,
              description: "Revolving utilisation is 42% of the total limit.",
              recommendation:
                "Utilisation above 30% weighs against the score; paying balances down below that line is the usual next step.",
              measured: 42,
              unit: "percent",
            },
            {
              factor: "Length of credit history",
              currentImpact: "positive",
              impactScore: 15,
              description:
                "Oldest account is 9.4 years old; the average is 5.1 years.",
              recommendation: null,
              measured: 9.4,
              unit: "years",
            },
          ],
          improvementOpportunities: [
            {
              id: "factor-0",
              factor: "Payment history",
              description:
                "Bringing every account current is the single largest factor available to you.",
              weight: 35,
            },
          ],
          alerts: [
            {
              id: "alert-1",
              type: "new_inquiry",
              severity: "medium",
              title: "New hard inquiry",
              description: "A lender checked your credit file.",
              date: "2026-09-10T00:00:00.000Z",
              actionable: false,
            },
          ],
          recommendedActions: [
            "Bringing every account current is the single largest factor available to you.",
            "Utilisation above 30% weighs against the score; paying balances down below that line is the usual next step.",
          ],
          measurements: {
            accountsAnalyzed: 4,
            utilizationPercent: 42,
            onTimePercent: 75,
            oldestAccountYears: 9.4,
            averageAccountYears: 5.1,
            accountTypeCount: 2,
            recentlyOpenedCount: 0,
          },
        },
        _meta: {
          accountsAnalyzed: 4,
          dataSourcesUsed: ["credit_accounts", "credit_alerts"],
          unsupportedFields: ["predictions"],
        },
      }),
    );
  }),

  // 6b. Credit Factors
  /**
   * Mirrors GET /api/credit/factors as it really answers.
   *
   * This handler used to return a FLAT array of five factors, including
   * payment_history at "98% on-time payments" and credit_utilization at "32%".
   * Both are wrong twice over: the route nests its two lists under `data`, and
   * those are two of the three factors it reports as UNCOMPUTABLE — utilization
   * because financial_accounts.credit_limit is never written, payment history
   * because it needs a linked credit report.
   *
   * A shared mock that answers a question the real route refuses is worse than
   * no mock: it is the thing every consumer's test is written against.
   */
  rest.get(`${BASE_URL}/api/credit/factors`, (req, res, ctx) => {
    return res(
      ctx.json({
        success: true,
        data: {
          factors: [
            {
              id: "credit_age",
              name: "Credit Age",
              impact: "positive",
              category: "credit_age",
              status: "good",
              value: "7 year average across your linked accounts",
              description: "Your credit history length is good.",
              recommendation: "Keep old accounts open to maintain average age.",
              percentImpact: 15,
            },
            {
              id: "credit_mix",
              name: "Credit Mix",
              impact: "positive",
              category: "credit_mix",
              status: "good",
              value: "2 of 3 account types",
              description: "You have a diverse mix of credit accounts.",
              recommendation: "Maintain your current mix of credit types.",
              percentImpact: 10,
            },
          ],
          unavailable: [
            {
              id: "payment_history",
              name: "Payment History",
              percentImpact: 35,
              blockedBy:
                "Needs a linked credit report. Rent payments reported through Fynvita appear under Payment History in Credit Builder.",
            },
            {
              id: "credit_utilization",
              name: "Credit Utilization",
              percentImpact: 30,
              blockedBy:
                "Needs credit limits from your linked cards, which are not captured yet.",
            },
            {
              id: "new_credit",
              name: "New Credit",
              percentImpact: 10,
              blockedBy: "Needs a linked credit report.",
            },
          ],
        },
      }),
    );
  }),

  // 7. Dispute Management - AI Dispute Strategy
  rest.get(
    `${BASE_URL}/api/financial/disputes/ai-strategy`,
    (req, res, ctx) => {
      return res(
        ctx.json({
          data: {
            strategyScore: 85,
            overallSuccessScore: 85,
            disputes: [
              {
                id: "1",
                itemType: "Late Payment",
                itemDescription:
                  "Late payment on Chase Bank credit card - March 2024",
                bureau: "equifax",
                successProbability: 65,
                estimatedImpact: 35,
                recommendedStrategy: "Goodwill Letter",
                strategyDescription:
                  "Request goodwill adjustment from creditor based on positive payment history",
                difficulty: "medium",
                timeline: "30-45 days",
                priority: "high",
              },
            ],
            recommendations: [
              {
                id: "1",
                title: "Draft goodwill letter",
                description: "Use template to request removal of late payment",
                priority: "high",
                impact: "medium",
                difficulty: "easy",
              },
            ],
            opportunities: [
              {
                id: "1",
                itemType: "Late Payment",
                itemDescription:
                  "Late payment on Chase Bank credit card - March 2024",
                bureau: "equifax",
                successProbability: 65,
                estimatedImpact: 35,
                recommendedStrategy: "Goodwill Letter",
                strategyDescription:
                  "Request goodwill adjustment from creditor based on positive payment history",
                difficulty: "medium",
                timeline: "30-45 days",
                priority: "high",
              },
            ],
            templates: [
              {
                id: "1",
                name: "Goodwill Adjustment Request",
                description:
                  "Template for requesting goodwill removal of late payment",
                successRate: 65,
                bestFor: [
                  "Late payments",
                  "Good payment history",
                  "Established relationship",
                ],
                steps: [
                  "Acknowledge the late payment",
                  "Explain circumstances",
                  "Highlight positive payment history",
                  "Request goodwill adjustment",
                ],
                legalBasis: "Voluntary creditor action - no legal requirement",
              },
            ],
            evidenceAssessments: [
              {
                itemId: "1",
                itemDescription: "Late payment on Chase Bank",
                evidenceStrength: "moderate",
                strengthScore: 70,
                missingEvidence: [
                  "Payment history documentation",
                  "Proof of circumstances",
                ],
                recommendations: [
                  "Gather bank statements",
                  "Document hardship if applicable",
                ],
              },
            ],
            timelinePredictions: [
              {
                disputeType: "Goodwill Letter",
                estimatedDays: 37,
                confidence: 75,
                milestones: [
                  { day: 0, event: "Send goodwill letter" },
                  { day: 14, event: "Follow up if no response" },
                  { day: 30, event: "Expected response" },
                ],
              },
            ],
            recommendedNextSteps: [
              "Draft goodwill letter using template",
              "Gather supporting documentation",
              "Send letter via certified mail",
              "Set reminder for 14-day follow-up",
            ],
          },
        }),
      );
    },
  ),

  // 8. Investments - AI Investment Insights
  //
  // Mirrors what the route actually returns. It used to answer with AAPL
  // buy calls and price targets, which the server no longer invents:
  // `recommendations`, `marketPredictions` and `performanceForecasts` are
  // empty and declared unsupported, because price targets need an analyst
  // feed this product does not have. A handler that keeps sending them would
  // let the component tests pass against a contract nothing honours.
  rest.get(
    `${BASE_URL}/api/financial/investments/ai-insights`,
    (req, res, ctx) => {
      return res(
        ctx.json({
          success: true,
          data: {
            portfolioHealthScore: 62,
            riskAnalysis: {
              overallRisk: "medium",
              riskScore: 38,
              factors: [
                {
                  factor: "Single-position concentration",
                  level: "medium",
                  description: "The largest holding is 31.4% of the portfolio.",
                },
                {
                  factor: "Number of holdings",
                  level: "medium",
                  description: "6 holdings.",
                },
              ],
              recommendations: [
                "AAPL is 31.4% of the portfolio — a loss there moves the whole balance.",
              ],
            },
            diversificationSuggestions: [
              { id: "alloc-0", assetClass: "Technology", currentAllocation: 54.2, value: 27100 },
              { id: "alloc-1", assetClass: "Healthcare", currentAllocation: 24.6, value: 12300 },
            ],
            holdingsSummary: {
              holdingCount: 6,
              totalValue: 50000,
              totalCost: 44000,
              unrealisedGain: 6000,
              unrealisedGainPercent: 13.64,
              largestPositionSymbol: "AAPL",
              largestPositionPercent: 31.4,
              concentrationIndex: 2140,
            },
            aiInsights: [
              "AAPL is 31.4% of the portfolio — a loss there moves the whole balance.",
              "54.2% of the portfolio is in Technology.",
            ],
            recommendations: [],
            marketPredictions: [],
            performanceForecasts: [],
          },
          _meta: {
            holdingsAnalyzed: 6,
            dataSourcesUsed: ["investment_holdings"],
            unsupportedFields: [
              "recommendations",
              "marketPredictions",
              "performanceForecasts",
            ],
          },
        }),
      );
    },
  ),

  // 8b. Investments - Comprehensive Analysis
  rest.post(
    `${BASE_URL}/api/investments/comprehensive-analysis`,
    async (req, res, ctx) => {
      const body = await req.json();
      const { symbol = "AAPL", timeframe = "1d" } = body;

      return res(
        ctx.json({
          success: true,
          data: {
            symbol: symbol.toUpperCase(),
            analyzedAt: new Date().toISOString(),
            currentPrice: 150.25,
            overallSignal: "buy",
            overallConfidence: 0.85,
            riskLevel: "moderate",
            compositeScore: {
              overall: 75,
              technical: 80,
              fundamental: 70,
              sentiment: 75,
              pattern: 72,
              confidence: 0.85,
              signal: "buy",
            },
            correlationAnalysis: {
              overallAlignment: 0.78,
              alignmentLevel: "strong",
              technicalFundamentalCorrelation: 0.82,
              sentimentTechnicalCorrelation: 0.75,
              patternSentimentCorrelation: 0.77,
            },
            keyInsights: [
              "Strong technical momentum with RSI at 65",
              "Positive earnings trend over last 4 quarters",
              "Sentiment analysis shows bullish market sentiment",
              "Pattern recognition identifies bullish flag formation",
            ],
            risks: [
              "Market volatility may increase in short term",
              "Sector rotation risk from tech to value stocks",
              "Potential resistance at $155 price level",
            ],
            opportunities: [
              "Growth potential in AI and services segments",
              "Market expansion in emerging markets",
              "Strong cash flow supports dividend growth",
            ],
            summary:
              "Strong buy signal with high confidence based on alignment across technical, fundamental, sentiment, and pattern analysis. Consider entry near current levels with stop loss at $145.",
          },
        }),
      );
    },
  ),

  // 9. Credit Builder - AI Credit Roadmap
  //
  // Realigned with the route, which now derives everything from the caller's
  // own `credit_builder_actions`, `credit_scores` and `credit_accounts`. The
  // old handler answered with the route's former fabricated payload — a 665
  // target, "Pay $1,200 toward Chase card", an 85 roadmapScore — so any test
  // written against it was asserting invented data.
  //
  // The two percentages are what the module actually computes: a milestone's
  // is the share of ITS OWN actions completed, and a prediction's is the
  // caller's completion rate across all of them. Neither forecasts a bureau.
  rest.get(
    `${BASE_URL}/api/financial/credit-builder/ai-roadmap`,
    (req, res, ctx) => {
      return res(
        ctx.json({
          success: true,
          data: {
            milestones: [
              {
                id: "milestone-utilization",
                title: "Credit utilization",
                description: "2 recorded actions in this area.",
                targetScore: 690,
                estimatedDays: 30,
                actions: [
                  "Pay down the highest-utilization card",
                  "Set a balance alert at 30%",
                ],
                priority: "high",
                status: "in_progress",
                successProbability: 50,
              },
              {
                id: "milestone-payment_history",
                title: "Payment history",
                description: "1 recorded action in this area.",
                targetScore: 702,
                estimatedDays: 30,
                actions: ["Set up autopay on every card"],
                priority: "medium",
                status: "upcoming",
                successProbability: 0,
              },
            ],
            timelinePredictions: [
              {
                milestone: "Credit utilization",
                currentScore: 668,
                targetScore: 690,
                estimatedDate: "2026-10-21T00:00:00.000Z",
                confidence: 33,
                requiredActions: 2,
              },
            ],
            prioritizedActions: [
              {
                id: "act-1",
                title: "Pay down the highest-utilization card",
                description: "Credit utilization \u2014 worth 22 points on your report.",
                impact: 22,
                difficulty: "medium",
                timeToComplete: "30 days",
                priority: "medium",
                category: "utilization",
                completed: false,
              },
              {
                id: "act-2",
                title: "Set up autopay on every card",
                description: "Payment history \u2014 worth 12 points on your report.",
                impact: 12,
                difficulty: "medium",
                timeToComplete: "30 days",
                priority: "medium",
                category: "payment_history",
                completed: false,
              },
              {
                id: "act-3",
                title: "Set a balance alert at 30%",
                description: "Credit utilization \u2014 worth 0 points on your report.",
                impact: 0,
                difficulty: "easy",
                timeToComplete: "30 days",
                priority: "low",
                category: "utilization",
                completed: true,
              },
            ],
            progressMetrics: {
              currentScore: 668,
              startingScore: 640,
              targetScore: 702,
              pointsGained: 28,
              daysElapsed: 90,
              estimatedDaysRemaining: 60,
              completionPercentage: 0,
              onTrack: true,
            },
            strategyRecommendations: [
              {
                id: "strategy-highest-impact",
                strategy: "Work the highest-impact actions first",
                description:
                  "Your 2 outstanding actions are worth 34 points in total.",
                expectedImpact: 34,
                timeframe: "60 days",
                difficulty: "hard",
                steps: [
                  "Pay down the highest-utilization card",
                  "Set up autopay on every card",
                ],
              },
            ],
            roadmapScore: 0,
            nextSteps: [
              "Pay down the highest-utilization card",
              "Set up autopay on every card",
            ],
          },
          _meta: {
            dataSourcesUsed: [
              "credit_builder_actions",
              "credit_scores",
              "credit_accounts",
            ],
            actionsRead: 3,
            accountsRead: 1,
            scoreOnFile: true,
          },
        }),
      );
    },
  ),

  // 10. Credit Repair - AI Credit Repair Strategy
  //
  // Realigned with the route, which now derives everything from the caller's
  // own accounts. The old handler answered with the route's former fabricated
  // payload — a Capital One late payment at 85%, a Chase card at 78%
  // utilization, repairScore 88 — so any component test written against it was
  // asserting invented data. Names are generic on purpose: a fixture that
  // names a real creditor reads as real to whoever edits it next.
  rest.get(
    `${BASE_URL}/api/financial/credit-repair/ai-strategy`,
    (req, res, ctx) => {
      return res(
        ctx.json({
          success: true,
          data: {
            prioritizedActions: [
              {
                id: "acct-collection",
                title: "Dispute collection account",
                description: "Collection reported by Example Collections",
                category: "dispute",
                impact: 22,
                successProbability: 68,
                timeframe: "30 days",
                difficulty: "medium",
                priority: "critical",
                steps: [
                  "Request validation of the debt",
                  "File a dispute with the reporting bureau",
                ],
                estimatedCost: "$0",
                timeframeDays: 30,
              },
              {
                id: "utilization",
                title: "Reduce revolving utilization to 10%",
                description: "Pay down $3,500 across 1 revolving account",
                category: "utilization",
                impact: 18,
                successProbability: 90,
                timeframe: "60 days",
                difficulty: "medium",
                priority: "high",
                steps: ["Pay $3,500 before the next statement close"],
                estimatedCost: "$3,500",
                timeframeDays: 60,
              },
            ],
            impactPredictions: [
              {
                action: "Dispute collection account",
                currentScore: 640,
                predictedScore: 662,
                scoreIncrease: 22,
                confidence: 70,
                timeToImpact: "30 days",
              },
              {
                action: "Reduce revolving utilization to 10%",
                currentScore: 640,
                predictedScore: 658,
                scoreIncrease: 18,
                confidence: 90,
                timeToImpact: "60 days",
              },
            ],
            timelineEstimates: [
              {
                phase: "Phase 1: Immediate actions (0-30 days)",
                duration: "30 days",
                actions: ["Dispute collection account"],
                expectedScoreRange: { min: 640, max: 662 },
                milestones: ["Dispute collection account — 30 days"],
              },
              {
                phase: "Phase 2: Follow-through (30-60 days)",
                duration: "30 days",
                actions: ["Reduce revolving utilization to 10%"],
                expectedScoreRange: { min: 662, max: 680 },
                milestones: ["Reduce revolving utilization to 10% — 60 days"],
              },
            ],
            successMetrics: {
              overallSuccessProbability: 68,
              estimatedScoreIncrease: 40,
              estimatedTimeframe: "60 days",
              confidenceLevel: "medium",
              riskFactors: [
                "Bureau may verify the collection as reported",
              ],
            },
            strategyOptimizations: [
              {
                id: "strategy-dispute",
                strategy: "Dispute-led repair",
                description:
                  "Challenge the 1 disputable item on your report under the FCRA.",
                pros: [
                  "Costs nothing — the bureaus must investigate at their own expense",
                ],
                cons: [
                  "An accurate item that is verified will stay on the report",
                ],
                bestFor: ["Reports carrying items you believe are inaccurate"],
                expectedOutcome: "Up to 22 points in about 30 days",
                successRate: 68,
              },
            ],
            repairScore: 54,
            quickWins: ["Pay $3,500 before the next statement close"],
          },
          _meta: {
            dataSourcesUsed: [
              "credit_accounts",
              "credit_scores",
              "ai-dispute-analyzer",
              "credit-score-simulator",
            ],
            accountsRead: 2,
            scoreOnFile: true,
          },
        }),
      );
    },
  ),
];
