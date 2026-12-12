/**
 * AI Orchestrator
 *
 * High-level orchestration layer that combines AIML Service and Model Router
 * to provide intelligent, multi-model AI workflows for credit repair tasks.
 *
 * Features:
 * - Automatic model selection based on task type
 * - Multi-model consensus for critical decisions
 * - Fallback mechanisms for reliability
 * - Cost optimization
 * - Performance tracking
 */

import { z } from "zod";
import { AIMLService, ChatMessage, ChatOptions } from "./aiml-service";
import { ModelRouter, TaskType } from "./model-router";
import { redactPII } from "./security/input-validation";
import type { AdvancedStrategy } from "./disputes/advanced-strategies";

/** What a compliance review must hold; the model's JSON is checked against it. */
const ComplianceReviewSchema = z.object({
  compliant: z.boolean(),
  issues: z.array(z.string()),
  recommendations: z.array(z.string()),
  risk_level: z.string().toLowerCase().pipe(z.enum(["low", "medium", "high"])),
});

export interface CreditReportItem {
  accountNumber?: string;
  creditorName?: string;
  accountType?: string;
  balance?: number;
  status?: string;
  dateOpened?: string;
  lastUpdated?: string;
  remarks?: string;
}

export interface CreditReport {
  accounts?: CreditReportItem[];
  inquiries?: Array<{
    creditor?: string;
    date?: string;
    type?: string;
  }>;
  publicRecords?: Array<{
    type?: string;
    date?: string;
    amount?: number;
  }>;
}

/**
 * What the model is told to write a goodwill letter's body from. Nothing here
 * identifies the customer or the account: the caller sets the name, address
 * and account reference around the body itself.
 */
export interface GoodwillLetterBodyInput {
  creditorName: string;
  /** Formatted for the letter, not parsed — the caller owns the locale. */
  latePaymentDate: string;
  reason: string;
  /** What happened, in the customer's own words. */
  circumstances?: string;
  /** How long they have been a customer of this creditor, as they stated it. */
  customerFor?: string;
  /** Their other late payments with this creditor, as they stated them. */
  otherLatePayments?: string;
}

/**
 * What the model is told to write a dispute letter's body from (ADR-0019).
 * Nothing here identifies the consumer or the account: Fynvita sets the name,
 * address, date, bureau address and account reference around the body.
 */
export interface DisputeLetterBodyInput {
  /** The bureau's name, e.g. "Equifax". */
  bureauName: string;
  /** What the item is, as the report or the consumer describes it. */
  itemDescription: string;
  itemType?: string;
  /** Why the consumer disputes it, in their words. */
  reason: string;
  additionalContext?: string;
}

/**
 * What a strategy letter's body is written from (ADR-0020). The route has read
 * `values` against the strategy's declared inputs and refused anything that
 * identifies the consumer; an optional input left blank is absent.
 */
export interface StrategyLetterBodyInput {
  strategy: AdvancedStrategy;
  values: Record<string, string>;
  /** The bureau's name, in a letter to a bureau. */
  bureauName?: string;
}

/** What the guidance reads for an optional input the consumer left blank. */
const NOT_GIVEN = "not given";

export interface CreditAnalysisInput {
  creditReport: CreditReport;
  creditScore?: number;
  goals?: string[];
}

export interface CreditAnalysisOutput {
  score_factors: string[];
  negative_items: Array<{
    item: string;
    impact: "high" | "medium" | "low";
    disputable: boolean;
    reason: string;
  }>;
  positive_items: string[];
  action_plan: Array<{
    step: number;
    action: string;
    timeline: string;
    priority: "high" | "medium" | "low";
  }>;
  timeline_estimate: string;
  estimated_score_improvement: number;
}

export interface LoanStrategyInput {
  loanData: {
    totalBalance: number;
    interestRate: number;
    loanType: string;
    servicer: string;
    monthlyPayment?: number;
  };
  financialSituation: {
    income: number;
    familySize: number;
    state: string;
    employmentType: string;
  };
  goals?: string[];
}

export interface LoanStrategyOutput {
  recommended_plan: {
    name: string;
    description: string;
    monthly_payment: number;
    total_cost: number;
    forgiveness_eligible: boolean;
    forgiveness_timeline?: string;
  };
  alternative_plans: Array<{
    name: string;
    monthly_payment: number;
    total_cost: number;
    pros: string[];
    cons: string[];
  }>;
  pslf_analysis: {
    eligible: boolean;
    qualifying_payments: number;
    remaining_payments: number;
    estimated_forgiveness_amount: number;
  };
  tax_implications: string;
  recommendations: string[];
}

export interface IndividualResponse {
  model: string;
  content: string | null;
}

export interface ConsensusResult<T = string> {
  consensus: T;
  individual_responses: IndividualResponse[];
  models_used: string[];
  confidence_score: number;
}

/**
 * AI Orchestrator Class
 *
 * Orchestrates complex AI workflows using multiple models
 */
export class AIOrchestrator {
  private aiml: AIMLService;
  private router: ModelRouter;

  constructor(aiml?: AIMLService, router?: ModelRouter) {
    this.aiml = aiml || new AIMLService();
    this.router = router || new ModelRouter();
  }

  /**
   * Generate a goodwill adjustment letter.
   *
   * A goodwill letter asks a creditor to remove an accurately-reported late
   * payment as a courtesy. It is NOT a dispute — nothing is alleged to be
   * wrong — so it routes through `DOCUMENT_GENERATION` rather than
   * `DISPUTE_GENERATION`. Both map to the same models today; the distinction
   * keeps dispute routing and any metric keyed on it honest.
   *
   * `negotiation-service` used to hold this prompt and answer with the literal
   * string "[AI-generated letter would appear here based on the prompt]",
   * which the goodwill route then SAVED as the user's letter and returned 201
   * for. Prompts for domain workflows live here, next to the model choice and
   * the token budget that make them work.
   *
   * Only the body is asked for. The customer's name and address and the
   * account number used to be in this prompt, so they went to the external
   * model with every letter; the caller now sets them around the body.
   */
  async generateGoodwillLetterBody(
    input: GoodwillLetterBodyInput,
  ): Promise<string> {
    const model = this.router.getModel(TaskType.DOCUMENT_GENERATION);

    const systemPrompt = `You are an expert consumer credit advocate who writes goodwill adjustment letters.

A goodwill letter asks a creditor to remove an accurately-reported late payment as a courtesy. It is not a dispute: the debt and the lateness are not contested.

Write only the body of the letter: the paragraphs between the greeting and the sign-off. The sender's name and address, the date, the creditor's address, the account reference, the greeting and the signature are added around your text. Never write any of them, and never leave a placeholder such as [Your Name] for anything you were not given.

The body should:
1. Acknowledge the late payment honestly
2. Explain the circumstance without excuse-making or self-pity
3. Mention the customer's history with the creditor only as the customer stated it, and not at all if they stated nothing
4. Ask plainly for the adjustment as a courtesy, not as an entitlement
5. Commit to on-time payment going forward
6. Stay warm and respectful — a person reads this and chooses whether to help

Never claim the reporting is inaccurate, never cite FCRA dispute rights, and never threaten. Those belong in a dispute letter and they make a goodwill request fail.`;

    // What the customer typed is redacted before it leaves for the model
    // (ADR-0019); the answers we word ourselves need nothing.
    const statedFacts = [
      input.circumstances &&
        `**In the customer's words:** ${redactPII(input.circumstances)}`,
      input.customerFor &&
        `**Customer of this creditor for:** ${input.customerFor} (as the customer stated it)`,
      input.otherLatePayments &&
        `**Other late payments with this creditor:** ${input.otherLatePayments} (as the customer stated it)`,
    ].filter(Boolean);

    const userPrompt = `Write the body of a goodwill adjustment letter.

**Creditor:** ${redactPII(input.creditorName)}
**Late payment date:** ${input.latePaymentDate}
**Reason for the late payment:** ${redactPII(input.reason)}
${statedFacts.join("\n")}

**Requirements:**
- Three or four short paragraphs; the whole letter must fit on one page
- Address only the facts given above; invent no account history, no dates, and no dollar amounts
- End with a clear, single request

Write the body now.`;

    const messages: ChatMessage[] = [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ];

    const response = await this.aiml.chat(model, messages, {
      temperature: 0.7,
      max_tokens: 2500,
    });

    // An empty completion saved as a draft is the same defect as the
    // placeholder this replaces: the user ends up holding a letter that is not
    // one. Fail instead.
    const body = response.choices[0]?.message?.content?.trim() ?? "";
    if (!body) {
      throw new Error("Goodwill letter generation returned an empty letter");
    }
    return body;
  }

  /**
   * Write the body of a dispute letter to a credit bureau (ADR-0019).
   *
   * Only the body is asked for: Fynvita composes the letter around it from the
   * profile and the bureau's dispute address.
   *
   * Returns the model it asked, so a caller that names the model names the
   * one that wrote this body.
   */
  async generateDisputeLetterBody(
    input: DisputeLetterBodyInput,
  ): Promise<{ body: string; model: string }> {
    const model = this.router.getModel(TaskType.DISPUTE_GENERATION);

    const systemPrompt = `You are an expert consumer advocate who writes credit report dispute letters under the Fair Credit Reporting Act (FCRA).

A dispute letter asks a credit bureau to reinvestigate information the consumer says is inaccurate or incomplete, and to correct or delete it.

Write only the body of the letter: the paragraphs between the greeting and the sign-off. The consumer's name and address, the date, the bureau's address, the reference line, the greeting and the signature are added around your text. Never write any of them, and never leave a placeholder such as [Your Name] or [Account Number] for anything you were not given.

The body should:
1. Identify the disputed item as it is described, adding no details
2. State plainly why the consumer says it is inaccurate, in their terms
3. Request a reinvestigation under Section 611 of the FCRA (15 U.S.C. § 1681i), and the correction or deletion of anything that cannot be verified
4. Ask for the results in writing
5. Stay firm, factual and professional

Never invent facts, dates, dollar amounts, account details or legal claims the consumer did not state, and never threaten.`;

    // What the consumer typed is redacted before it leaves for the model.
    const facts = [
      `**Disputed item:** ${redactPII(input.itemDescription)}`,
      input.itemType && `**Item type:** ${redactPII(input.itemType)}`,
      `**Why the consumer disputes it, in their words:** ${redactPII(input.reason)}`,
      input.additionalContext &&
        `**More from the consumer:** ${redactPII(input.additionalContext)}`,
    ].filter(Boolean);

    const userPrompt = `Write the body of a dispute letter to ${input.bureauName}.

${facts.join("\n")}

**Requirements:**
- Two to four short paragraphs; the whole letter must fit on one page
- Address only the facts given above
- End with a clear request for reinvestigation and for correction or deletion

Write the body now.`;

    const messages: ChatMessage[] = [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ];

    const response = await this.aiml.chat(model, messages, {
      temperature: 0.7,
      max_tokens: 2500,
    });

    const body = response.choices[0]?.message?.content?.trim() ?? "";
    if (!body) {
      throw new Error("Dispute letter generation returned an empty letter");
    }
    return { body, model };
  }

  /**
   * The body of a strategy letter (ADR-0020): the strategy's guidance with
   * every `{KEY}` filled, each value redacted, sent for the body alone. The
   * frame, including the recipient, is Fynvita's.
   */
  async generateStrategyLetterBody(
    input: StrategyLetterBodyInput,
  ): Promise<{ body: string; model: string }> {
    const model = this.router.getModel(TaskType.DISPUTE_GENERATION);

    const systemPrompt = `You are an expert consumer advocate who writes letters about credit reporting and debt collection under the Fair Credit Reporting Act (FCRA) and the Fair Debt Collection Practices Act (FDCPA).

Write only the body of the letter: the paragraphs between the greeting and the sign-off. The consumer's name and address, the date, the recipient's name and address, the reference line, the greeting and the signature are added around your text. Never write any of them, and never leave a placeholder such as [Your Name] or [Account Number] for anything you were not given.

Follow the strategy's guidance for what the letter asks and how firm it is. Never invent facts, dates, dollar amounts or account details the consumer did not give. Cite laws only by statute section, such as FCRA § 611 or FDCPA § 809(b); never cite a court case.`;

    const guidance = input.strategy.aiPrompt.replace(/\{([A-Z_]+)\}/g, (_match, key: string) => {
      const value = key === "BUREAU_NAME" ? input.bureauName : input.values[key];
      return value ? redactPII(value) : NOT_GIVEN;
    });

    const userPrompt = `${guidance}

**Requirements:**
- Two to four short paragraphs; the whole letter must fit on one page
- Address only the facts given above; where one is marked "${NOT_GIVEN}", write the letter without it

Write the body now.`;

    const messages: ChatMessage[] = [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ];

    const response = await this.aiml.chat(model, messages, {
      temperature: 0.7,
      max_tokens: 2500,
    });

    const body = response.choices[0]?.message?.content?.trim() ?? "";
    if (!body) {
      throw new Error("Strategy letter generation returned an empty letter");
    }
    return { body, model };
  }

  /**
   * Analyze credit report
   *
   * Uses DeepSeek R1 for advanced reasoning and analysis
   *
   * @param input - Credit analysis input
   * @returns Comprehensive credit analysis
   */
  async analyzeCreditReport(
    input: CreditAnalysisInput,
  ): Promise<CreditAnalysisOutput> {
    const model = this.router.getModel(TaskType.CREDIT_ANALYSIS);

    const systemPrompt = `You are a credit analysis expert with deep knowledge of credit scoring models (FICO, VantageScore), credit reporting, and credit repair strategies.

Analyze credit reports to identify:
1. Factors affecting credit score
2. Negative items that can be disputed
3. Positive items to leverage
4. Actionable steps to improve credit
5. Realistic timelines

Provide detailed, data-driven analysis with specific recommendations.`;

    const userPrompt = `Analyze this credit report and provide a comprehensive analysis:

**Credit Report:**
${JSON.stringify(input.creditReport, null, 2)}

${input.creditScore ? `**Current Credit Score:** ${input.creditScore}` : ""}

${input.goals ? `**User Goals:**\n${input.goals.map((g, i) => `${i + 1}. ${g}`).join("\n")}` : ""}

**Required Output Format (JSON):**
{
  "score_factors": ["factor1", "factor2", ...],
  "negative_items": [
    {
      "item": "description",
      "impact": "high|medium|low",
      "disputable": true|false,
      "reason": "why disputable or not"
    }
  ],
  "positive_items": ["item1", "item2", ...],
  "action_plan": [
    {
      "step": 1,
      "action": "specific action",
      "timeline": "timeframe",
      "priority": "high|medium|low"
    }
  ],
  "timeline_estimate": "overall timeline",
  "estimated_score_improvement": number
}

Provide only the JSON output, no additional text.`;

    const messages: ChatMessage[] = [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ];

    const response = await this.aiml.chat(model, messages, {
      temperature: 0.3,
      max_tokens: 3000,
    });

    const content = response.choices[0].message.content || "";

    // Extract JSON from response (handle markdown code blocks)
    const jsonMatch =
      content.match(/```json\n([\s\S]*?)\n```/) || content.match(/\{[\s\S]*\}/);
    const jsonStr = jsonMatch ? jsonMatch[1] || jsonMatch[0] : content;

    try {
      return JSON.parse(jsonStr);
    } catch (error) {
      // AIOrchestrator error: Failed to parse credit analysis response
      throw new Error("Failed to parse credit analysis response");
    }
  }

  /**
   * Generate student loan repayment strategy
   *
   * Uses DeepSeek V3.1 Terminus for advanced mathematical reasoning
   *
   * @param input - Loan strategy input
   * @returns Comprehensive loan repayment strategy
   */
  async generateLoanStrategy(
    input: LoanStrategyInput,
  ): Promise<LoanStrategyOutput> {
    const model = this.router.getModel(TaskType.STUDENT_LOAN_STRATEGY);

    const systemPrompt = `You are a student loan expert with comprehensive knowledge of:
- Federal student loan programs (Direct, FFEL, Perkins)
- Income-Driven Repayment (IDR) plans (PAYE, REPAYE, IBR, ICR)
- Public Service Loan Forgiveness (PSLF)
- Teacher Loan Forgiveness
- Income-based calculations and formulas
- Tax implications of forgiveness
- Loan consolidation strategies

Use advanced mathematical reasoning to calculate optimal repayment strategies that minimize total cost while considering the borrower's financial situation and goals.`;

    const userPrompt = `Calculate the optimal student loan repayment strategy:

**Loan Data:**
${JSON.stringify(input.loanData, null, 2)}

**Financial Situation:**
${JSON.stringify(input.financialSituation, null, 2)}

${input.goals ? `**Goals:**\n${input.goals.map((g, i) => `${i + 1}. ${g}`).join("\n")}` : ""}

**Analysis Required:**
1. Calculate payments for all applicable IDR plans
2. Compare total costs across plans
3. Analyze PSLF eligibility and timeline
4. Calculate potential forgiveness amounts
5. Assess tax implications
6. Provide specific recommendations

**Required Output Format (JSON):**
{
  "recommended_plan": {
    "name": "plan name",
    "description": "why this plan",
    "monthly_payment": number,
    "total_cost": number,
    "forgiveness_eligible": boolean,
    "forgiveness_timeline": "timeline if applicable"
  },
  "alternative_plans": [
    {
      "name": "plan name",
      "monthly_payment": number,
      "total_cost": number,
      "pros": ["pro1", "pro2"],
      "cons": ["con1", "con2"]
    }
  ],
  "pslf_analysis": {
    "eligible": boolean,
    "qualifying_payments": number,
    "remaining_payments": number,
    "estimated_forgiveness_amount": number
  },
  "tax_implications": "description",
  "recommendations": ["rec1", "rec2", ...]
}

Provide detailed calculations and reasoning. Output only the JSON, no additional text.`;

    const messages: ChatMessage[] = [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ];

    const response = await this.aiml.chat(model, messages, {
      temperature: 0.2,
      max_tokens: 4000,
    });

    const content = response.choices[0].message.content || "";

    // Extract JSON from response
    const jsonMatch =
      content.match(/```json\n([\s\S]*?)\n```/) || content.match(/\{[\s\S]*\}/);
    const jsonStr = jsonMatch ? jsonMatch[1] || jsonMatch[0] : content;

    try {
      return JSON.parse(jsonStr);
    } catch (error) {
      // AIOrchestrator error: Failed to parse loan strategy response
      throw new Error("Failed to parse loan strategy response");
    }
  }

  /**
   * Get legal compliance review
   *
   * Ensures content complies with FCRA, FDCPA, and other regulations
   *
   * @param content - Content to review
   * @param contentType - Type of content (dispute_letter, advice, etc.)
   * @returns Compliance review with issues and recommendations
   */
  async reviewCompliance(
    content: string,
    contentType: string,
  ): Promise<{
    compliant: boolean;
    issues: string[];
    recommendations: string[];
    risk_level: "low" | "medium" | "high";
  }> {
    const model = this.router.getModel(TaskType.LEGAL_COMPLIANCE);

    const systemPrompt = `You are a legal compliance expert specializing in consumer financial protection laws:
- Fair Credit Reporting Act (FCRA)
- Fair Debt Collection Practices Act (FDCPA)
- Consumer Financial Protection Bureau (CFPB) regulations
- State consumer protection laws

Review content for legal compliance and identify potential issues.`;

    const userPrompt = `Review this ${contentType} for legal compliance:

**Content:**
${content}

**Required Output Format (JSON):**
{
  "compliant": boolean,
  "issues": ["issue1", "issue2", ...],
  "recommendations": ["rec1", "rec2", ...],
  "risk_level": "low|medium|high"
}

Provide only the JSON output.`;

    const messages: ChatMessage[] = [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ];

    const response = await this.aiml.chat(model, messages, {
      temperature: 0.2,
      max_tokens: 1500,
    });

    const content_response = response.choices[0].message.content || "";
    const jsonMatch =
      content_response.match(/```json\n([\s\S]*?)\n```/) ||
      content_response.match(/\{[\s\S]*\}/);
    const jsonStr = jsonMatch ? jsonMatch[1] || jsonMatch[0] : content_response;

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonStr);
    } catch (error) {
      // AIOrchestrator error: Failed to parse compliance review response
      throw new Error("Failed to parse compliance review response");
    }
    const review = ComplianceReviewSchema.safeParse(parsed);
    if (!review.success) {
      throw new Error("Compliance review response was not a review");
    }
    return review.data;
  }

  /**
   * Multi-model consensus
   *
   * Get responses from multiple models and synthesize the best answer
   * Useful for critical decisions where accuracy is paramount
   *
   * @param taskType - Type of task
   * @param prompt - User prompt
   * @param options - Optional chat parameters
   * @returns Consensus result with individual responses
   */
  async getConsensus<T = string>(
    taskType: TaskType,
    prompt: string,
    options?: ChatOptions,
  ): Promise<ConsensusResult<T>> {
    const models = this.router.getAllModels(taskType);

    if (models.length < 2) {
      throw new Error(
        `Consensus requires at least 2 models, but only ${models.length} available for ${taskType}`,
      );
    }

    // Get responses from multiple models in parallel
    const responses = await Promise.all(
      models.map(async (model) => {
        try {
          const response = await this.aiml.chat(
            model,
            [{ role: "user", content: prompt }],
            options,
          );
          return {
            model,
            content: response.choices[0].message.content,
            success: true,
          };
        } catch (error) {
          // AIOrchestrator error: Model failed
          return {
            model,
            content: null,
            success: false,
            error: error instanceof Error ? error.message : "Unknown error",
          };
        }
      }),
    );

    // Filter successful responses
    const successfulResponses = responses.filter((r) => r.success && r.content);

    if (successfulResponses.length === 0) {
      throw new Error("All models failed to generate responses");
    }

    // Use a meta-model to synthesize the best answer
    const metaModel = "openai/gpt-5-pro";
    const synthesisPrompt = `You are a meta-analyst synthesizing responses from multiple AI models.

Given these ${successfulResponses.length} AI responses to the same question, synthesize the best answer by:
1. Identifying common themes and agreements
2. Resolving contradictions with reasoning
3. Combining unique insights from each response
4. Providing a comprehensive, accurate synthesis

**Original Question:**
${prompt}

**Responses:**
${successfulResponses
  .map(
    (r, i) => `
**Response ${i + 1} (${r.model}):**
${r.content}
`,
  )
  .join("\n")}

**Your Task:**
Provide a comprehensive synthesis that represents the best combined answer. If the responses are in JSON format, output JSON. Otherwise, output natural language.`;

    const synthesisResponse = await this.aiml.chat(
      metaModel,
      [{ role: "user", content: synthesisPrompt }],
      { ...options, temperature: 0.3 },
    );

    const consensusContent = synthesisResponse.choices[0].message.content;

    // Calculate confidence score based on agreement
    const confidence_score = this.calculateConfidenceScore(
      successfulResponses.map((r) => r.content!),
    );

    return {
      consensus: consensusContent as T,
      individual_responses: successfulResponses.map((r) => ({
        model: r.model,
        content: r.content,
      })),
      models_used: successfulResponses.map((r) => r.model),
      confidence_score,
    };
  }

  /**
   * Calculate confidence score based on response similarity
   *
   * @param responses - Array of response contents
   * @returns Confidence score (0-1)
   */
  private calculateConfidenceScore(responses: string[]): number {
    if (responses.length < 2) return 1.0;

    // Simple heuristic: calculate similarity based on common words
    const wordSets = responses.map(
      (r) =>
        new Set(
          r
            .toLowerCase()
            .split(/\s+/)
            .filter((w) => w.length > 3),
        ),
    );

    let totalSimilarity = 0;
    let comparisons = 0;

    for (let i = 0; i < wordSets.length; i++) {
      for (let j = i + 1; j < wordSets.length; j++) {
        const intersection = new Set(
          Array.from(wordSets[i]).filter((x) => wordSets[j].has(x)),
        );
        const union = new Set(
          Array.from(wordSets[i]).concat(Array.from(wordSets[j])),
        );
        const similarity = intersection.size / union.size;
        totalSimilarity += similarity;
        comparisons++;
      }
    }

    return comparisons > 0 ? totalSimilarity / comparisons : 0.5;
  }

  /**
   * Generate quick response using fast model
   *
   * @param prompt - User prompt
   * @param systemPrompt - Optional system prompt
   * @returns Quick response
   */
  async quickResponse(prompt: string, systemPrompt?: string): Promise<string> {
    const model = this.router.getModel(TaskType.QUICK_RESPONSE);

    const messages: ChatMessage[] = [];
    if (systemPrompt) {
      messages.push({ role: "system", content: systemPrompt });
    }
    messages.push({ role: "user", content: prompt });

    const response = await this.aiml.chat(model, messages, {
      temperature: 0.7,
      max_tokens: 500,
    });

    return response.choices[0].message.content || "";
  }

  /**
   * Get the underlying AIML service
   */
  getAIMLService(): AIMLService {
    return this.aiml;
  }

  /**
   * Get the underlying model router
   */
  getModelRouter(): ModelRouter {
    return this.router;
  }
}

/**
 * Create a singleton instance of AIOrchestrator
 */
let orchestratorInstance: AIOrchestrator | null = null;

export function getAIOrchestrator(): AIOrchestrator {
  if (!orchestratorInstance) {
    orchestratorInstance = new AIOrchestrator();
  }
  return orchestratorInstance;
}

/**
 * Reset the singleton instance (useful for testing)
 */
export function resetAIOrchestrator(): void {
  orchestratorInstance = null;
}

export default AIOrchestrator;
