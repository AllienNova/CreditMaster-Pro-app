/**
 * Financial Chat Types
 *
 * Phase 6.1.1: Type definitions for conversational AI financial planning
 * Comprehensive types for chat sessions, messages, intents, and responses
 */

// ============================================================================
// ENUMS
// ============================================================================

export enum MessageRole {
  USER = "user",
  ASSISTANT = "assistant",
  SYSTEM = "system",
}

export enum IntentType {
  QUESTION = "question",
  ACTION = "action",
  EDUCATION = "education",
  PORTFOLIO_ANALYSIS = "portfolio_analysis",
  INVESTMENT_ADVICE = "investment_advice",
  BUDGET_PLANNING = "budget_planning",
  DEBT_STRATEGY = "debt_strategy",
  CREDIT_IMPROVEMENT = "credit_improvement",
  MARKET_INSIGHTS = "market_insights",
  RISK_ASSESSMENT = "risk_assessment",
}

// ============================================================================
// CORE INTERFACES
// ============================================================================

export interface ChatSession {
  id: string;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
  title?: string;
  metadata?: ChatMetadata;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: MessageRole;
  content: string;
  timestamp: Date;
  metadata?: MessageMetadata;
}

export interface ChatContext {
  userId: string;
  /** null: could not be read. */
  portfolioData?: PortfolioContext | null;
  userPreferences?: Record<string, unknown> | null;
  /** Messages before the one being answered, oldest first. */
  sessionHistory?: ChatMessage[];
  /** null: could not be read. Empty: the user has none. */
  financialGoals?: FinancialGoal[] | null;
  riskSettings?: Record<string, unknown> | null;
}

export interface ChatIntent {
  type: IntentType;
  confidence: number;
  entities?: EntityExtraction[];
}

export interface ChatResponse {
  message: string;
  intent?: ChatIntent;
  educationalContent?: EducationalContent[];
  metadata?: ResponseMetadata;
}

// ============================================================================
// SUPPORTING TYPES
// ============================================================================

export interface ChatMetadata {
  messageCount?: number;
  lastMessageAt?: Date;
  tags?: string[];
  category?: string;
  archived?: boolean;
}

export interface MessageMetadata {
  tokens?: number;
  model?: string;
  processingTime?: number;
  intentType?: string;
  intentConfidence?: number;
  suggestedActions?: Array<{ label: string; action: string }>;
  educationalContent?: Array<{ title: string; summary: string }>;
}

export interface PortfolioContext {
  /** Sum of the holdings that have a price. */
  totalValue: number;
  unpricedHoldings: number;
  holdings: Array<{
    symbol: string;
    quantity: number;
    currentValue: number | null;
    gainLoss: number | null;
  }>;
  returnSincePurchasePercent: number | null;
  allocation: {
    stocks: number;
    bonds: number;
    crypto: number;
    cash: number;
  } | null;
}

export interface FinancialGoal {
  name: string;
  type: string;
  status: string | null;
  targetAmount: number;
  currentAmount: number | null;
  targetDate: string | null;
}

export interface EntityExtraction {
  type: "symbol" | "amount" | "date" | "percentage" | "category" | "asset_type";
  value: string | number | Date;
  confidence: number;
  context?: string;
}

export interface EducationalContent {
  title: string;
  summary: string;
  category:
    | "investing"
    | "budgeting"
    | "debt"
    | "credit"
    | "retirement"
    | "taxes";
  difficulty: "beginner" | "intermediate" | "advanced";
  readTime: number; // minutes
  url?: string;
  keyTakeaways?: string[];
}

export interface ResponseMetadata {
  processingTime: number;
  model: string;
  tokensUsed: number;
  confidence: number;
  sources?: string[];
  disclaimer?: string;
}

// ============================================================================
// REQUEST/RESPONSE SCHEMAS
// ============================================================================

export interface CreateSessionRequest {
  userId: string;
  title?: string;
  initialContext?: Partial<ChatContext>;
}

export interface SendMessageRequest {
  sessionId: string;
  message: string;
  streaming?: boolean;
}

export interface GetMessagesRequest {
  sessionId: string;
  limit?: number;
  offset?: number;
  beforeTimestamp?: Date;
}

export interface UpdateSessionRequest {
  title?: string;
  metadata?: Partial<ChatMetadata>;
}

// ============================================================================
// DATABASE SCHEMAS
// ============================================================================

export interface ChatSessionDB {
  id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
  title: string | null;
  metadata: Record<string, any> | null;
  message_count: number;
  last_message_at: string | null;
  archived: boolean;
}

export interface ChatMessageDB {
  id: string;
  session_id: string;
  role: string;
  content: string;
  timestamp: string;
  metadata: Record<string, any> | null;
  intent_type: string | null;
  intent_confidence: number | null;
}

// ============================================================================
// VALIDATION SCHEMAS
// ============================================================================

export const ChatSessionSchema = {
  id: "string",
  userId: "string",
  createdAt: "Date",
  updatedAt: "Date",
  title: "string?",
  metadata: "object?",
} as const;

export const ChatMessageSchema = {
  id: "string",
  sessionId: "string",
  role: "MessageRole",
  content: "string",
  timestamp: "Date",
  metadata: "object?",
} as const;

export const ChatIntentSchema = {
  type: "IntentType",
  confidence: "number",
  entities: "array?",
} as const;
