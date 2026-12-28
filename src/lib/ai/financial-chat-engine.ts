/**
 * Financial Chat Engine
 *
 * Phase 6.1.2: Conversational AI for financial planning
 * Answers questions about money; it does not carry out actions.
 */

import { v4 as uuidv4 } from "uuid";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { getModelRouter, TaskType } from "@/lib/model-router";
import {
  ChatSession,
  ChatMessage,
  ChatContext,
  ChatIntent,
  ChatResponse,
  MessageRole,
  MessageMetadata,
  IntentType,
  PortfolioContext,
  FinancialGoal,
  ChatSessionDB,
  ChatMessageDB,
  EducationalContent,
} from "./types/financial-chat.types";
import {
  INTENT_DETECTION_SYSTEM_PROMPT,
  RESPONSE_GENERATION_SYSTEM_PROMPT,
} from "./prompts/financial-chat-prompts";
import { sanitizeUserInput, sanitizeContextValue } from "@/lib/aiml/sanitizer";

/** How many earlier messages the assistant sees with each question. */
const CONTEXT_MESSAGE_COUNT = 10;

const INTENT_TYPES = new Set<unknown>(Object.values(IntentType));
const DEFAULT_CONFIDENCE = 0.5;

const REPLY_FAILED_MESSAGE =
  "I couldn't answer that just now. Please try again in a moment.";

interface HoldingRow {
  symbol: string;
  quantity: number;
  average_cost: number;
  current_value: number | null;
  asset_type: string | null;
}

/**
 * What the model is told. Unknown stays null so the reply can say "I can't see
 * that" instead of reading a failed lookup as zero. The user id and row ids
 * are left out: the model has no use for them.
 */
function describeContextForModel(context: ChatContext): string {
  return sanitizeContextValue(
    JSON.stringify(
      {
        investments: context.portfolioData ?? null,
        goals: context.financialGoals ?? null,
        preferences: context.userPreferences ?? null,
        tradingLimits: context.riskSettings ?? null,
      },
      null,
      2,
    ),
  );
}

function describeConversation(context: ChatContext): string {
  const lines = (context.sessionHistory ?? []).map(
    (m) => `${m.role}: ${m.content}`,
  );
  return lines.length > 0
    ? sanitizeUserInput(lines.join("\n"))
    : "(no earlier messages)";
}

/**
 * Financial Chat Engine
 *
 * Reads and writes conversations and asks the model for each reply.
 *
 * Nothing here is cached. Replies are built from the conversation, and a cached
 * copy (which also counted "no messages yet" as a hit) hid the question that
 * had just been asked.
 */
export class FinancialChatEngine {
  private get supabase() {
    return getServiceRoleClient();
  }

  /**
   * Create a new chat session
   */
  async createSession(userId: string, title?: string): Promise<ChatSession> {
    const sessionId = uuidv4();
    const now = new Date().toISOString();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (this.supabase as any)
      // idor-audit: pk-owner-checked — every route entry into this engine
      // (/api/chat/financial and /sessions/[id]) selects the session and
      // returns 403 unless session.user_id === user.id before calling in.
      .from("chat_sessions")
      .insert({
        id: sessionId,
        user_id: userId,
        created_at: now,
        updated_at: now,
        title: title || "New Chat",
        metadata: {},
        message_count: 0,
        archived: false,
      })
      .select()
      .single();

    if (error) {
      throw new Error(`Failed to create chat session: ${error.message}`);
    }

    return this.mapSessionFromDB(data);
  }

  /**
   * Send a message and get AI response
   */
  async sendMessage(sessionId: string, message: string): Promise<ChatResponse> {
    const startTime = Date.now();

    // Save user message
    const userMessage = await this.saveMessage(
      sessionId,
      MessageRole.USER,
      message,
    );

    const context = await this.getChatContext(sessionId, userMessage.id);
    const intent = await this.detectIntent(message, context);
    const responseText = await this.generateResponse(message, intent, context);

    // Save assistant message
    await this.saveMessage(sessionId, MessageRole.ASSISTANT, responseText, {
      intentType: intent.type,
      intentConfidence: intent.confidence,
    });

    // Update session
    await this.updateSessionTimestamp(sessionId);

    // Build response
    const processingTime = Date.now() - startTime;
    const response: ChatResponse = {
      message: responseText,
      intent,
      educationalContent: this.generateEducationalContent(intent),
      metadata: {
        processingTime,
        model: getModelRouter().getModel(TaskType.FINANCIAL_ADVICE),
        tokensUsed: 0, // Will be populated by model router
        confidence: intent.confidence,
        disclaimer: this.getFinancialDisclaimer(),
      },
    };

    return response;
  }

  /**
   * Get session history
   */
  async getSessionHistory(
    sessionId: string,
    limit: number = 50,
  ): Promise<ChatMessage[]> {
    const { data, error } = await this.supabase
      .from("chat_messages")
      .select("*")
      .eq("session_id", sessionId)
      .order("timestamp", { ascending: false })
      .limit(limit);

    if (error) {
      throw new Error(`Failed to get session history: ${error.message}`);
    }

    return data.map(this.mapMessageFromDB).reverse();
  }

  /**
   * Detect user intent from message
   */
  async detectIntent(
    message: string,
    context: ChatContext,
  ): Promise<ChatIntent> {
    const sanitizedMessage = sanitizeUserInput(message);

    try {
      const response = await getModelRouter().complete(
        TaskType.FINANCIAL_ADVICE,
        [
          { role: "system", content: INTENT_DETECTION_SYSTEM_PROMPT },
          {
            role: "user",
            content: `User message:\n${sanitizedMessage}\n\nEarlier messages:\n${describeConversation(context)}`,
          },
        ],
        {
          max_tokens: 500,
          temperature: 0.3,
        },
      );

      // Parse AI response to extract intent
      const responseText = response.choices[0].message.content || "";
      const intentData = this.parseIntentResponse(responseText);
      return intentData;
    } catch (error) {
      // Chat engine error:('Intent detection failed:', error);
      // Fallback to basic intent
      return {
        type: IntentType.QUESTION,
        confidence: DEFAULT_CONFIDENCE,
        entities: [],
      };
    }
  }

  /**
   * Answer the user's message
   */
  async generateResponse(
    message: string,
    intent: ChatIntent,
    context: ChatContext,
  ): Promise<string> {
    const content = [
      `User message:\n${sanitizeUserInput(message)}`,
      `Earlier messages:\n${describeConversation(context)}`,
      `Topic:\n${sanitizeContextValue(JSON.stringify(intent))}`,
      `What Fynvita knows about this user:\n${describeContextForModel(context)}`,
    ].join("\n\n");

    try {
      const response = await getModelRouter().complete(
        TaskType.FINANCIAL_ADVICE,
        [
          { role: "system", content: RESPONSE_GENERATION_SYSTEM_PROMPT },
          { role: "user", content },
        ],
        {
          max_tokens: 1000,
          temperature: 0.7,
        },
      );

      return (
        response.choices[0].message.content?.trim() || REPLY_FAILED_MESSAGE
      );
    } catch (error) {
      console.error(
        "Chat reply failed:",
        error instanceof Error ? error.message : "unknown error",
      );
      return REPLY_FAILED_MESSAGE;
    }
  }

  /**
   * Get user sessions
   */
  async getUserSessions(
    userId: string,
    limit: number = 20,
  ): Promise<ChatSession[]> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (this.supabase as any)
      // idor-audit: pk-owner-checked — every route entry into this engine
      // (/api/chat/financial and /sessions/[id]) selects the session and
      // returns 403 unless session.user_id === user.id before calling in.
      .from("chat_sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("archived", false)
      .order("updated_at", { ascending: false })
      .limit(limit);

    if (error) {
      throw new Error(`Failed to get user sessions: ${error.message}`);
    }

    return data.map(this.mapSessionFromDB);
  }

  /**
   * Update session
   */
  async updateSession(
    sessionId: string,
    updates: { title?: string; metadata?: any },
  ): Promise<ChatSession> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (this.supabase as any)
      // idor-audit: pk-owner-checked — every route entry into this engine
      // (/api/chat/financial and /sessions/[id]) selects the session and
      // returns 403 unless session.user_id === user.id before calling in.
      .from("chat_sessions")
      .update({
        ...updates,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId)
      .select()
      .single();

    if (error) {
      throw new Error(`Failed to update session: ${error.message}`);
    }

    return this.mapSessionFromDB(data);
  }

  /**
   * Delete session
   */
  async deleteSession(sessionId: string): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (this.supabase as any)
      // idor-audit: pk-owner-checked — every route entry into this engine
      // (/api/chat/financial and /sessions/[id]) selects the session and
      // returns 403 unless session.user_id === user.id before calling in.
      .from("chat_sessions")
      .update({ archived: true })
      .eq("id", sessionId);

    if (error) {
      throw new Error(`Failed to delete session: ${error.message}`);
    }
  }

  // ============================================================================
  // PRIVATE HELPER METHODS
  // ============================================================================

  /**
   * Get chat context for a session
   */
  private async getChatContext(
    sessionId: string,
    currentMessageId: string,
  ): Promise<ChatContext> {
    // Get session to find user ID
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: session, error: sessionError } = await (this.supabase as any)
      // idor-audit: pk-owner-checked — every route entry into this engine
      // (/api/chat/financial and /sessions/[id]) selects the session and
      // returns 403 unless session.user_id === user.id before calling in.
      .from("chat_sessions")
      .select("user_id")
      .eq("id", sessionId)
      .single();

    if (sessionError || !session) {
      throw new Error("Session not found");
    }

    const userId = session.user_id;

    const [
      recentMessages,
      portfolioData,
      userPreferences,
      financialGoals,
      riskSettings,
    ] = await Promise.all([
      this.getSessionHistory(sessionId, CONTEXT_MESSAGE_COUNT + 1),
      this.getPortfolioData(userId),
      this.getUserPreferences(userId),
      this.getFinancialGoals(userId),
      this.getRiskSettings(userId),
    ]);

    return {
      userId,
      portfolioData,
      sessionHistory: recentMessages.filter((m) => m.id !== currentMessageId),
      userPreferences,
      financialGoals,
      riskSettings,
    };
  }

  /**
   * Save a message to the database
   */
  private async saveMessage(
    sessionId: string,
    role: MessageRole,
    content: string,
    metadata?: MessageMetadata,
  ): Promise<ChatMessage> {
    const messageId = uuidv4();
    const now = new Date().toISOString();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (this.supabase as any)
      .from("chat_messages")
      .insert({
        id: messageId,
        session_id: sessionId,
        role,
        content,
        timestamp: now,
        metadata: metadata || {},
        intent_type: metadata?.intentType || null,
        intent_confidence: metadata?.intentConfidence ?? null,
      })
      .select()
      .single();

    if (error) {
      throw new Error(`Failed to save message: ${error.message}`);
    }

    // The message count is kept by the trigger on chat_messages.
    return this.mapMessageFromDB(data);
  }

  /**
   * Update session timestamp
   */
  private async updateSessionTimestamp(sessionId: string): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (this.supabase as any)
      // idor-audit: pk-owner-checked — every route entry into this engine
      // (/api/chat/financial and /sessions/[id]) selects the session and
      // returns 403 unless session.user_id === user.id before calling in.
      .from("chat_sessions")
      .update({
        updated_at: new Date().toISOString(),
        last_message_at: new Date().toISOString(),
      })
      .eq("id", sessionId);
  }

  /**
   * Parse intent response from AI
   */
  private parseIntentResponse(response: string): ChatIntent {
    try {
      // Extract JSON from response (handle markdown code blocks)
      const jsonMatch =
        response.match(/```json\s*([\s\S]*?)\s*```/) ||
        response.match(/{[\s\S]*}/);
      if (!jsonMatch) {
        throw new Error("No JSON found in response");
      }

      const jsonStr = jsonMatch[1] || jsonMatch[0];
      const parsed = JSON.parse(jsonStr);

      // The confidence is stored in a numeric(5,4) column. A model that answers
      // 95 or "high" would make the insert fail and lose the finished reply.
      return {
        type: INTENT_TYPES.has(parsed.type) ? parsed.type : IntentType.QUESTION,
        confidence:
          typeof parsed.confidence === "number" &&
          parsed.confidence >= 0 &&
          parsed.confidence <= 1
            ? parsed.confidence
            : DEFAULT_CONFIDENCE,
        entities: Array.isArray(parsed.entities) ? parsed.entities : [],
      };
    } catch (error) {
      // Chat engine error:('Failed to parse intent response:', error);
      return {
        type: IntentType.QUESTION,
        confidence: DEFAULT_CONFIDENCE,
        entities: [],
      };
    }
  }

  /**
   * Generate educational content based on intent
   */
  private generateEducationalContent(intent: ChatIntent): EducationalContent[] {
    const content: EducationalContent[] = [];

    // Add relevant educational content based on intent
    switch (intent.type) {
      case IntentType.INVESTMENT_ADVICE:
        content.push({
          title: "Understanding Investment Risk",
          summary:
            "Learn about different types of investment risks and how to manage them",
          category: "investing",
          difficulty: "beginner",
          readTime: 5,
          keyTakeaways: [
            "Diversification reduces risk",
            "Higher returns usually mean higher risk",
            "Time horizon affects risk tolerance",
          ],
        });
        break;

      case IntentType.BUDGET_PLANNING:
        content.push({
          title: "50/30/20 Budgeting Rule",
          summary:
            "A simple budgeting framework: 50% needs, 30% wants, 20% savings",
          category: "budgeting",
          difficulty: "beginner",
          readTime: 3,
          keyTakeaways: [
            "50% for essential needs",
            "30% for discretionary spending",
            "20% for savings and debt repayment",
          ],
        });
        break;

      case IntentType.DEBT_STRATEGY:
        content.push({
          title: "Debt Avalanche vs. Debt Snowball",
          summary: "Compare two popular debt repayment strategies",
          category: "debt",
          difficulty: "intermediate",
          readTime: 7,
          keyTakeaways: [
            "Avalanche: Pay highest interest first (saves money)",
            "Snowball: Pay smallest balance first (psychological wins)",
            "Choose based on your personality and situation",
          ],
        });
        break;
    }

    return content;
  }

  /**
   * Get financial disclaimer
   */
  private getFinancialDisclaimer(): string {
    return "This information is for educational purposes only and should not be considered as financial advice. Please consult with a licensed financial advisor before making investment decisions.";
  }

  /**
   * Map database session to ChatSession
   */
  private mapSessionFromDB(dbSession: ChatSessionDB): ChatSession {
    return {
      id: dbSession.id,
      userId: dbSession.user_id,
      createdAt: new Date(dbSession.created_at),
      updatedAt: new Date(dbSession.updated_at),
      title: dbSession.title || undefined,
      metadata: dbSession.metadata || undefined,
    };
  }

  /**
   * Map database message to ChatMessage
   */
  private mapMessageFromDB(dbMessage: ChatMessageDB): ChatMessage {
    return {
      id: dbMessage.id,
      sessionId: dbMessage.session_id,
      role: dbMessage.role as MessageRole,
      content: dbMessage.content,
      timestamp: new Date(dbMessage.timestamp),
      metadata: dbMessage.metadata || undefined,
    };
  }

  // ============================================================================
  // WHAT THE ASSISTANT CAN SEE
  // ============================================================================

  /**
   * The user's holdings, or null when they could not be read.
   */
  private async getPortfolioData(
    userId: string,
  ): Promise<PortfolioContext | null> {
    const { data, error } = await this.supabase
      .from("investment_holdings")
      .select("symbol, quantity, average_cost, current_value, asset_type")
      .eq("user_id", userId);

    if (error || !data) return null;
    return summarizeHoldings(data as HoldingRow[]);
  }

  /**
   * The user's saved preferences (profiles.preferences), or null.
   */
  private async getUserPreferences(
    userId: string,
  ): Promise<Record<string, unknown> | null> {
    const { data, error } = await this.supabase
      .from("profiles")
      .select("preferences")
      .eq("id", userId)
      .maybeSingle();

    return error ? null : (data?.preferences ?? null);
  }

  /**
   * The user's goals, or null when they could not be read. An empty list means
   * the user has none.
   */
  private async getFinancialGoals(
    userId: string,
  ): Promise<FinancialGoal[] | null> {
    const { data, error } = await this.supabase
      .from("financial_goals")
      .select("name, type, status, target_amount, current_amount, target_date")
      .eq("user_id", userId);

    if (error || !data) return null;
    return data.map((goal) => ({
      name: goal.name,
      type: goal.type,
      status: goal.status,
      targetAmount: goal.target_amount,
      currentAmount: goal.current_amount,
      targetDate: goal.target_date,
    }));
  }

  /**
   * The trading limits the user set, or null.
   */
  private async getRiskSettings(
    userId: string,
  ): Promise<Record<string, unknown> | null> {
    const { data, error } = await this.supabase
      .from("user_risk_settings")
      .select("settings")
      .eq("user_id", userId)
      .maybeSingle();

    return error ? null : (data?.settings ?? null);
  }
}

function classifyAsset(
  assetType: string | null,
): keyof NonNullable<PortfolioContext["allocation"]> {
  const type = (assetType ?? "stock").toLowerCase();
  if (type.includes("bond") || type.includes("fixed")) return "bonds";
  if (type.includes("crypto")) return "crypto";
  if (type.includes("cash") || type.includes("money market")) return "cash";
  return "stocks";
}

/**
 * Totals cover priced holdings only, and `unpricedHoldings` says how many were
 * left out. Daily, weekly and yearly returns need price history that is not
 * kept, so only the return since purchase is given.
 */
function summarizeHoldings(rows: HoldingRow[]): PortfolioContext {
  const priced = rows.filter((row) => row.current_value != null);
  const totalValue = priced.reduce(
    (sum, r) => sum + Number(r.current_value),
    0,
  );
  const totalCost = priced.reduce(
    (sum, r) => sum + Number(r.average_cost) * Number(r.quantity),
    0,
  );

  const totals = { stocks: 0, bonds: 0, crypto: 0, cash: 0 };
  for (const row of priced) {
    totals[classifyAsset(row.asset_type)] += Number(row.current_value);
  }
  const share = (value: number) => Math.round((value / totalValue) * 100);

  return {
    totalValue,
    unpricedHoldings: rows.length - priced.length,
    holdings: rows.map((row) => ({
      symbol: row.symbol,
      quantity: Number(row.quantity),
      currentValue:
        row.current_value == null ? null : Number(row.current_value),
      gainLoss:
        row.current_value == null
          ? null
          : Number(row.current_value) -
            Number(row.average_cost) * Number(row.quantity),
    })),
    returnSincePurchasePercent:
      totalCost > 0
        ? Math.round(((totalValue - totalCost) / totalCost) * 10000) / 100
        : null,
    allocation:
      totalValue > 0
        ? {
            stocks: share(totals.stocks),
            bonds: share(totals.bonds),
            crypto: share(totals.crypto),
            cash: share(totals.cash),
          }
        : null,
  };
}
