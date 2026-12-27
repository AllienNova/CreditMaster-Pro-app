/**
 * Fynvita Mobile Trading API Service
 * Handles all trading-related API calls using the core API client
 */

import api from "./client";
import type { ApiResponse, RequestConfig } from "./types";

/**
 * For a request that trades: it happens now or visibly not at all. Queued
 * while offline it would replay later at another price; retried after a
 * timeout it could fill twice. Same rule as account erasure (user.ts).
 */
export const NOW_OR_NOT_AT_ALL: RequestConfig = {
  offlineSupport: false,
  retryCount: 0,
};

/** A caller's config for a request that trades: the rule above holds whatever it asks. */
const tradesNow = (config?: RequestConfig): RequestConfig => ({
  ...config,
  ...NOW_OR_NOT_AT_ALL,
});

// ============================================================================
// TYPES
// ============================================================================

export type OrderSide = "buy" | "sell";
export type OrderType =
  | "market"
  | "limit"
  | "stop"
  | "stop_limit"
  | "trailing_stop";
export type OrderStatus =
  | "new"
  | "pending"
  | "accepted"
  | "filled"
  | "partially_filled"
  | "canceled"
  | "rejected"
  | "expired";
export type TimeInForce = "day" | "gtc" | "opg" | "cls" | "ioc" | "fok";
export type PositionSide = "long" | "short";
export type SignalSource = "pctt" | "rule" | "ml" | "llm" | "fused";
export type SignalStatus = "active" | "triggered" | "expired" | "cancelled";
export type RiskLevel = "low" | "medium" | "high" | "critical";

export interface Order {
  id: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  quantity: number;
  filledQuantity?: number;
  limitPrice?: number;
  stopPrice?: number;
  trailPercent?: number;
  status: OrderStatus;
  timeInForce: TimeInForce;
  takeProfitPrice?: number;
  stopLossPrice?: number;
  clientOrderId?: string;
  strategyId?: string;
  signalId?: string;
  avgFilledPrice?: number;
  createdAt: string;
  updatedAt?: string;
  filledAt?: string;
  notes?: string;
}

export interface Position {
  id: string;
  symbol: string;
  side: PositionSide;
  quantity: number;
  avgEntryPrice: number;
  currentPrice: number;
  marketValue: number;
  unrealizedPL: number;
  unrealizedPLPercent: number;
  realizedPL?: number;
  stopLoss?: number;
  takeProfit?: number;
  riskPercent?: number;
  openedAt: string;
  strategyId?: string;
}

export interface TradingSignal {
  id: string;
  symbol: string;
  timestamp: string;
  source: SignalSource;
  type: "entry" | "exit";
  side: PositionSide;
  strength: number;
  confidence: number;
  entryPrice?: number;
  stopLoss?: number;
  targets?: number[];
  rationale?: string;
  expiresAt?: string;
  status: SignalStatus;
}

export interface RiskMetrics {
  portfolioHeat: number;
  maxHeat: number;
  heatUtilization: number;
  grossExposure: number;
  netExposure: number;
  longExposure: number;
  shortExposure: number;
  largestPosition: {
    symbol: string;
    value: number;
    percent: number;
  } | null;
  currentDrawdown: number;
  maxDrawdown: number;
  drawdownScaleFactor: number;
  dailyPL: number;
  dailyPLPercent: number;
  weeklyPL: number;
  monthlyPL: number;
  openPositions: number;
  correlatedGroups: string[][];
  riskScore: number;
  riskLevel: RiskLevel;
  canTrade: boolean;
  blockReasons: string[];
  killSwitch: {
    active: boolean;
    reason?: string;
    activatedAt?: string;
    activatedBy?: string;
  };
}

export interface RiskSettings {
  maxHeat: number;
  maxPositionSize: number;
  maxGrossExposure: number;
  maxNetExposure: number;
  maxDailyLoss: number;
  maxDrawdown: number;
  correlationThreshold: number;
  maxCorrelatedExposure: number;
  enableKillSwitch: boolean;
}

export interface PositionSummary {
  totalPositions: number;
  longPositions: number;
  shortPositions: number;
  totalValue: number;
  totalUnrealizedPL: number;
  totalRealizedPL: number;
  grossExposure: number;
  netExposure: number;
  dayPL: number;
  weekPL: number;
  monthPL: number;
  largestPosition: { symbol: string; value: number; percent: number } | null;
}

export interface OrderBlotter {
  orders: Order[];
  summary: {
    totalOrders: number;
    openOrders: number;
    filledToday: number;
    canceledToday: number;
    totalFilledValue: number;
  };
}

export interface TradeHistoryItem {
  id: string;
  symbol: string;
  direction: PositionSide;
  entryDate: string;
  entryPrice: number;
  exitDate?: string;
  exitPrice?: number;
  quantity: number;
  profitLoss?: number;
  profitLossPercent?: number;
  outcome?: "win" | "loss" | "breakeven";
  strategy?: string;
  notes?: string;
  holdingPeriodDays?: number;
}

export interface TradeStats {
  totalTrades: number;
  winRate: number;
  profitFactor: number;
  totalPL: number;
  averageWin: number;
  averageLoss: number;
  bestTrade: number;
  worstTrade: number;
  avgHoldingPeriod: number;
  largestDrawdown: number;
  expectancy: number;
}

/**
 * The paper account as GET /api/trading/paper returns it
 * (PaperTradingEngine.getAccount), which answers `data: null` when the user
 * has none yet. The balances are stored, not live: they change at each fill,
 * and `totalValue` is cash plus holdings at their last mark as of
 * `updatedAt`. The account carries no positions or orders; they have their
 * own routes.
 */
export interface PaperAccount {
  id: string;
  name: string;
  initialBalance: number;
  cashBalance: number;
  buyingPower: number;
  portfolioValue: number;
  totalValue: number;
  dayTradeCount: number;
  isPDTRestricted: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A position valued at the current quote (GET /api/trading/paper/positions). */
export interface PaperPosition {
  id: string;
  symbol: string;
  side: PositionSide;
  quantity: number;
  avgEntryPrice: number;
  currentPrice: number;
  marketValue: number;
  costBasis: number;
  unrealizedPL: number;
  /** Already a percentage: 5 means 5%. */
  unrealizedPLPercent: number;
  realizedPL: number;
  createdAt: string;
}

/** The engine's order states (src/lib/trading/orders/order-types.ts). */
export type PaperOrderStatus =
  | "pending"
  | "submitted"
  | "accepted"
  | "partial"
  | "filled"
  | "cancelled"
  | "rejected"
  | "expired"
  | "error";

/** States in which an order can still fill, and so can be cancelled. */
export const OPEN_PAPER_ORDER_STATUSES: readonly PaperOrderStatus[] = [
  "pending",
  "submitted",
  "accepted",
  "partial",
];

export interface PaperOrder {
  id: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  quantity: number;
  limitPrice?: number;
  status: PaperOrderStatus;
  filledQty: number;
  filledAvgPrice?: number;
  createdAt: string;
  filledAt?: string;
}

// ============================================================================
// WHAT A TRADING ANSWER MEANS
// ============================================================================

/** The paper routes' marker for "no price, so nothing was written" (503). */
const MARKET_DATA_UNAVAILABLE = "MARKET_DATA_UNAVAILABLE";

/**
 * Whether the server said for certain that nothing was done: a 4xx refusal,
 * or a paper route's MARKET_DATA_UNAVAILABLE, which it sends before writing
 * anything. Any other failure (a timeout, a dropped connection, a gateway's
 * 5xx, an answer this app can't read) may have happened anyway. A bare 503
 * is not enough: a gateway can send one after the work is done.
 */
export function refusedForCertain(res: ApiResponse<unknown>): boolean {
  const code = res.error?.code ?? "";
  if (/^HTTP_4\d\d$/.test(code)) return true;
  const details = res.error?.details as { code?: unknown } | undefined;
  return code === "HTTP_503" && details?.code === MARKET_DATA_UNAVAILABLE;
}

/** The server's own words for a refusal, or `fallback` when it gave none. */
export function refusalMessage(res: ApiResponse<unknown>, fallback: string): string {
  return res.error?.message ?? res.message ?? fallback;
}

// ============================================================================
// READING PAPER ANSWERS
// ============================================================================

// The screen formats every number and upper-cases every label it shows, so a
// field that is missing or not a finite number (NaN and Infinity reach JSON as
// null) would crash it. Answers are checked here, once, and an answer that
// fails becomes a failure that says so rather than a crash or a wrong figure.

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const hasNumbers = (row: Record<string, unknown>, keys: readonly string[]) =>
  keys.every((key) => isFiniteNumber(row[key]));
const hasText = (row: Record<string, unknown>, keys: readonly string[]) =>
  keys.every((key) => typeof row[key] === "string");
const isAbsentOrFinite = (value: unknown) => value == null || isFiniteNumber(value);

const PAPER_ORDER_STATUSES: readonly PaperOrderStatus[] = [
  "pending", "submitted", "accepted", "partial", "filled",
  "cancelled", "rejected", "expired", "error",
];

export function isPaperAccount(value: unknown): value is PaperAccount {
  return (
    isRecord(value) &&
    hasText(value, ["id", "name"]) &&
    hasNumbers(value, ["initialBalance", "cashBalance", "buyingPower", "portfolioValue", "totalValue"])
  );
}

export function isPaperPosition(value: unknown): value is PaperPosition {
  return (
    isRecord(value) &&
    hasText(value, ["id", "symbol"]) &&
    (value.side === "long" || value.side === "short") &&
    hasNumbers(value, [
      "quantity", "avgEntryPrice", "currentPrice", "marketValue",
      "unrealizedPL", "unrealizedPLPercent",
    ])
  );
}

export function isPaperOrder(value: unknown): value is PaperOrder {
  return (
    isRecord(value) &&
    hasText(value, ["id", "symbol", "type"]) &&
    (value.side === "buy" || value.side === "sell") &&
    PAPER_ORDER_STATUSES.includes(value.status as PaperOrderStatus) &&
    hasNumbers(value, ["quantity", "filledQty"]) &&
    isAbsentOrFinite(value.limitPrice) &&
    isAbsentOrFinite(value.filledAvgPrice)
  );
}

/** POST /trading/paper/positions/close answers { success, realizedPL, order }, unwrapped. */
const isClosedPosition = (value: unknown): value is { realizedPL: number } =>
  isRecord(value) && isFiniteNumber(value.realizedPL);

const isListOf =
  <T,>(isItem: (value: unknown) => value is T) =>
  (value: unknown): value is T[] =>
    Array.isArray(value) && value.every(isItem);

/**
 * A success whose data fails `isValid` becomes a failure naming `what`. Its
 * code is not a refusal, so an action answered this way reads as unconfirmed.
 */
async function checked<T>(
  request: Promise<ApiResponse<unknown>>,
  isValid: (value: unknown) => value is T,
  what: string,
): Promise<ApiResponse<T>> {
  const res = await request;
  if (!res.success || isValid(res.data)) return res as ApiResponse<T>;
  const message = `${what} came back in a form this app can't read.`;
  return {
    success: false,
    error: { code: "UNREADABLE_RESPONSE", message, retryable: false },
    message,
    timestamp: res.timestamp,
  };
}

/** What POST /api/trading/paper/orders accepts: the order types the engine can fill. */
export interface PaperOrderRequest {
  symbol: string;
  side: OrderSide;
  quantity: number;
  type: "market" | "limit";
  limitPrice?: number;
}

export interface TradeRecord {
  id: string;
  symbol: string;
  side: PositionSide;
  quantity: number;
  entryPrice: number;
  exitPrice: number;
  entryTime: string;
  exitTime: string;
  realizedPL: number;
  realizedPLPercent: number;
  strategy?: string;
  notes?: string;
}

export interface OrderRequest {
  symbol: string;
  side: OrderSide;
  quantity: number;
  type?: OrderType;
  limitPrice?: number;
  stopPrice?: number;
  trailPercent?: number;
  trailAmount?: number;
  timeInForce?: TimeInForce;
  extendedHours?: boolean;
  orderClass?: "simple" | "bracket" | "oco" | "oto";
  takeProfitPrice?: number;
  stopLossPrice?: number;
  stopLossLimitPrice?: number;
  clientOrderId?: string;
  signalId?: string;
  strategyId?: string;
  notes?: string;
}

// ============================================================================
// API RESPONSES
// ============================================================================

interface OrdersResponse {
  orders: Order[];
  openOrders: Order[];
  totalOpen: number;
}

interface PositionsResponse {
  positions: Position[];
  openPositions: Position[];
  summary: PositionSummary;
}

interface SignalsResponse {
  signals: TradingSignal[];
  count: number;
}

interface SignalSummaryResponse {
  total: number;
  active: number;
  bySource: Record<SignalSource, number>;
  bySide: Record<PositionSide, number>;
  avgConfidence: number;
  topSignals: TradingSignal[];
}

interface CreateOrderResponse {
  order: Order;
  validation: {
    isValid: boolean;
    errors?: Array<{ field: string; message: string }>;
    warnings?: string[];
  };
}

// ============================================================================
// TRADING API SERVICE
// ============================================================================

export const tradingApi = {
  // =========================================================================
  // ORDERS
  // =========================================================================

  /**
   * Get orders with optional filters
   */
  getOrders: (
    params?: {
      status?: OrderStatus[];
      side?: OrderSide;
      symbol?: string;
      limit?: number;
      offset?: number;
    },
    config?: RequestConfig,
  ): Promise<ApiResponse<OrdersResponse>> => {
    const queryParams = new URLSearchParams();
    if (params?.status) queryParams.append("status", params.status.join(","));
    if (params?.side) queryParams.append("side", params.side);
    if (params?.symbol) queryParams.append("symbol", params.symbol);
    if (params?.limit) queryParams.append("limit", params.limit.toString());
    if (params?.offset) queryParams.append("offset", params.offset.toString());
    const query = queryParams.toString();
    return api.get<OrdersResponse>(
      `/trading/orders${query ? `?${query}` : ""}`,
      config,
    );
  },

  /**
   * Get order by ID
   */
  getOrder: (
    orderId: string,
    config?: RequestConfig,
  ): Promise<ApiResponse<{ order: Order }>> =>
    api.get<{ order: Order }>(`/trading/orders?id=${encodeURIComponent(orderId)}`, config),

  /**
   * Get order blotter
   */
  getBlotter: (config?: RequestConfig): Promise<ApiResponse<OrderBlotter>> =>
    api.get<OrderBlotter>("/trading/orders?action=blotter", config),

  /**
   * Create a new order
   */
  createOrder: (
    order: OrderRequest,
    config?: RequestConfig,
  ): Promise<ApiResponse<CreateOrderResponse>> =>
    api.post<CreateOrderResponse>(
      "/trading/orders",
      { action: "create", ...order },
      tradesNow(config),
    ),

  /**
   * Validate order before submission
   */
  validateOrder: (
    order: OrderRequest,
    config?: RequestConfig,
  ): Promise<ApiResponse<{ validation: CreateOrderResponse["validation"] }>> =>
    api.post<{ validation: CreateOrderResponse["validation"] }>(
      "/trading/orders",
      { action: "validate", ...order },
      config,
    ),

  /**
   * Cancel an order
   */
  cancelOrder: (
    orderId: string,
    config?: RequestConfig,
  ): Promise<ApiResponse<{ success: boolean; message: string }>> =>
    api.delete<{ success: boolean; message: string }>(
      `/trading/orders?id=${encodeURIComponent(orderId)}`,
      tradesNow(config),
    ),

  /**
   * Cancel all open orders
   */
  cancelAllOrders: (
    config?: RequestConfig,
  ): Promise<ApiResponse<{ success: boolean; orderCount: number }>> =>
    api.delete<{ success: boolean; orderCount: number }>(
      "/trading/orders?all=true",
      tradesNow(config),
    ),

  // =========================================================================
  // POSITIONS
  // =========================================================================

  /**
   * Get positions with optional filters
   */
  getPositions: (
    params?: {
      status?: string[];
      side?: PositionSide;
      symbol?: string;
      limit?: number;
    },
    config?: RequestConfig,
  ): Promise<ApiResponse<PositionsResponse>> => {
    const queryParams = new URLSearchParams();
    if (params?.status) queryParams.append("status", params.status.join(","));
    if (params?.side) queryParams.append("side", params.side);
    if (params?.symbol) queryParams.append("symbol", params.symbol);
    if (params?.limit) queryParams.append("limit", params.limit.toString());
    const query = queryParams.toString();
    return api.get<PositionsResponse>(
      `/trading/positions${query ? `?${query}` : ""}`,
      config,
    );
  },

  /**
   * Get position by symbol
   */
  getPositionBySymbol: (
    symbol: string,
    config?: RequestConfig,
  ): Promise<
    ApiResponse<{ position: Position | null; hasPosition: boolean }>
  > =>
    api.get<{ position: Position | null; hasPosition: boolean }>(
      `/trading/positions?symbol=${encodeURIComponent(symbol)}`,
      config,
    ),

  /**
   * Get position summary
   */
  getPositionSummary: (
    config?: RequestConfig,
  ): Promise<ApiResponse<PositionSummary>> =>
    api.get<PositionSummary>("/trading/positions?action=summary", config),

  /**
   * Close a position
   */
  closePosition: (
    positionId: string,
    closePrice?: number,
    closeQuantity?: number,
    reason?: string,
    config?: RequestConfig,
  ): Promise<ApiResponse<{ position: Position; realizedPL: number }>> =>
    api.post<{ position: Position; realizedPL: number }>(
      "/trading/positions",
      { action: "close", positionId, closePrice, closeQuantity, reason },
      tradesNow(config),
    ),

  /**
   * Close all positions
   */
  closeAllPositions: (
    config?: RequestConfig,
  ): Promise<ApiResponse<{ closedCount: number; totalRealizedPL: number }>> =>
    api.post<{ closedCount: number; totalRealizedPL: number }>(
      "/trading/positions",
      { action: "closeAll" },
      tradesNow(config),
    ),

  /**
   * Update position prices
   */
  updatePrices: (
    prices: Record<string, number>,
    config?: RequestConfig,
  ): Promise<ApiResponse<{ summary: PositionSummary }>> =>
    api.post<{ summary: PositionSummary }>(
      "/trading/positions",
      { action: "updatePrices", prices },
      config,
    ),

  // =========================================================================
  // SIGNALS
  // =========================================================================

  /**
   * Get active trading signals
   */
  getActiveSignals: (
    params?: {
      symbol?: string;
      source?: SignalSource;
      minConfidence?: number;
      limit?: number;
    },
    config?: RequestConfig,
  ): Promise<ApiResponse<SignalsResponse>> => {
    const queryParams = new URLSearchParams();
    queryParams.append("action", "active");
    if (params?.symbol) queryParams.append("symbol", params.symbol);
    if (params?.source) queryParams.append("source", params.source);
    if (params?.minConfidence)
      queryParams.append("minConfidence", params.minConfidence.toString());
    if (params?.limit) queryParams.append("limit", params.limit.toString());
    return api.get<SignalsResponse>(
      `/trading/signals?${queryParams.toString()}`,
      config,
    );
  },

  /**
   * Get signal summary
   */
  getSignalSummary: (
    config?: RequestConfig,
  ): Promise<ApiResponse<SignalSummaryResponse>> =>
    api.get<SignalSummaryResponse>("/trading/signals?action=summary", config),

  /**
   * Analyze symbol for signals
   */
  analyzeSymbol: (
    symbol: string,
    timeframe?: string,
    includeEngines?: {
      pctt?: boolean;
      rule?: boolean;
      ml?: boolean;
      llm?: boolean;
    },
    config?: RequestConfig,
  ): Promise<
    ApiResponse<{
      symbol: string;
      timeframe: string;
      timestamp: string;
      engines: Record<string, unknown>;
      fusedSignal: {
        side: PositionSide;
        confidence: number;
        consensus: number;
      };
    }>
  > =>
    api.post<{
      symbol: string;
      timeframe: string;
      timestamp: string;
      engines: Record<string, unknown>;
      fusedSignal: {
        side: PositionSide;
        confidence: number;
        consensus: number;
      };
    }>(
      "/trading/signals",
      { action: "analyze", symbol, timeframe, includeEngines },
      config,
    ),

  /**
   * Create a manual signal
   */
  createSignal: (
    signal: Omit<TradingSignal, "id" | "timestamp" | "status">,
    config?: RequestConfig,
  ): Promise<ApiResponse<{ signal: TradingSignal }>> =>
    api.post<{ signal: TradingSignal }>(
      "/trading/signals",
      { action: "create", ...signal },
      config,
    ),

  /**
   * Cancel a signal
   */
  cancelSignal: (
    signalId: string,
    config?: RequestConfig,
  ): Promise<ApiResponse<{ signal: TradingSignal }>> =>
    api.post<{ signal: TradingSignal }>(
      "/trading/signals",
      { action: "cancel", signalId },
      config,
    ),

  // =========================================================================
  // RISK MANAGEMENT
  // =========================================================================

  /**
   * Get risk metrics
   */
  getRiskMetrics: (config?: RequestConfig): Promise<ApiResponse<RiskMetrics>> =>
    api.get<RiskMetrics>("/trading/risk?action=metrics", {
      enableCache: true,
      cacheTime: 5000,
      ...config,
    }),

  /**
   * Get risk settings
   */
  getRiskSettings: (
    config?: RequestConfig,
  ): Promise<ApiResponse<RiskSettings>> =>
    api.get<RiskSettings>("/trading/risk?action=settings", config),

  /**
   * Update risk settings
   */
  updateRiskSettings: (
    settings: Partial<RiskSettings>,
    config?: RequestConfig,
  ): Promise<ApiResponse<RiskSettings>> =>
    api.post<RiskSettings>(
      "/trading/risk",
      { action: "updateSettings", settings },
      config,
    ),

  /**
   * Activate kill switch
   */
  activateKillSwitch: (
    reason: string,
    config?: RequestConfig,
  ): Promise<ApiResponse<RiskMetrics["killSwitch"]>> =>
    api.post<RiskMetrics["killSwitch"]>(
      "/trading/risk",
      { action: "activateKillSwitch", reason },
      config,
    ),

  /**
   * Deactivate kill switch
   */
  deactivateKillSwitch: (
    config?: RequestConfig,
  ): Promise<ApiResponse<RiskMetrics["killSwitch"]>> =>
    api.post<RiskMetrics["killSwitch"]>(
      "/trading/risk",
      { action: "deactivateKillSwitch" },
      config,
    ),

  /**
   * Update account equity
   */
  updateEquity: (
    equity: number,
    config?: RequestConfig,
  ): Promise<ApiResponse<{ equity: number; peakEquity: number }>> =>
    api.post<{ equity: number; peakEquity: number }>(
      "/trading/risk",
      { action: "updateEquity", equity },
      config,
    ),

  // =========================================================================
  // TRADE HISTORY / JOURNAL
  // =========================================================================

  /**
   * Get trade history
   */
  getTradeHistory: (
    params?: {
      startDate?: string;
      endDate?: string;
      symbol?: string;
      outcome?: "win" | "loss" | "breakeven";
      limit?: number;
      offset?: number;
    },
    config?: RequestConfig,
  ): Promise<
    ApiResponse<{ trades: TradeHistoryItem[]; stats: TradeStats }>
  > => {
    const queryParams = new URLSearchParams();
    if (params?.startDate) queryParams.append("startDate", params.startDate);
    if (params?.endDate) queryParams.append("endDate", params.endDate);
    if (params?.symbol) queryParams.append("symbol", params.symbol);
    if (params?.outcome) queryParams.append("outcome", params.outcome);
    if (params?.limit) queryParams.append("limit", params.limit.toString());
    if (params?.offset) queryParams.append("offset", params.offset.toString());
    const query = queryParams.toString();
    // Note: This would need a backend route - using mock for now
    return api.get<{ trades: TradeHistoryItem[]; stats: TradeStats }>(
      `/trading/journal${query ? `?${query}` : ""}`,
      config,
    );
  },

  /**
   * Get trading statistics
   */
  getTradingStats: (
    period?: "day" | "week" | "month" | "year" | "all",
    config?: RequestConfig,
  ): Promise<ApiResponse<TradeStats>> =>
    api.get<TradeStats>(
      `/trading/journal/stats${period ? `?period=${period}` : ""}`,
      config,
    ),

  // =========================================================================
  // PAPER TRADING
  // =========================================================================

  /**
   * The user's paper account, or `data: null` when they have none yet.
   */
  getPaperAccount: (
    config?: RequestConfig,
  ): Promise<ApiResponse<PaperAccount | null>> =>
    // The account IS the collection root: src/app/api/trading/paper/route.ts
    // documents itself as "GET - Get user's paper trading account" and returns
    // engine.getAccount(user.id). There has never been an /account sub-route.
    checked(
      api.get<PaperAccount | null>("/trading/paper", config),
      (value): value is PaperAccount | null => value === null || isPaperAccount(value),
      "Your paper account",
    ),

  /**
   * Open a paper account with the server's starting balance.
   */
  createPaperAccount: (): Promise<ApiResponse<PaperAccount>> =>
    checked(
      api.post<PaperAccount>("/trading/paper", {}, NOW_OR_NOT_AT_ALL),
      isPaperAccount,
      "The new account",
    ),

  /**
   * Open positions, valued at the current quote. 503 when prices are
   * unavailable: the server does not value a position at a guess.
   */
  getPaperPositions: (
    config?: RequestConfig,
  ): Promise<ApiResponse<PaperPosition[]>> =>
    checked(
      api.get<PaperPosition[]>("/trading/paper/positions", config),
      isListOf(isPaperPosition),
      "Your positions",
    ),

  /**
   * Orders, newest first.
   */
  getPaperOrders: (config?: RequestConfig): Promise<ApiResponse<PaperOrder[]>> =>
    checked(
      api.get<PaperOrder[]>("/trading/paper/orders", config),
      isListOf(isPaperOrder),
      "Your orders",
    ),

  /**
   * Place a paper order. It fills at once or is refused; it never reaches a
   * broker. (Before this existed, the paper screen's order sheet posted to
   * the live /trading/orders route.)
   */
  placePaperOrder: (order: PaperOrderRequest): Promise<ApiResponse<PaperOrder>> =>
    checked(
      api.post<PaperOrder>("/trading/paper/orders", order, NOW_OR_NOT_AT_ALL),
      isPaperOrder,
      "The order",
    ),

  /**
   * Reset the account to its own starting balance, removing every position,
   * order and trade. The server takes no balance: it resets to the one the
   * account was opened with.
   */
  resetPaperAccount: (): Promise<ApiResponse<PaperAccount>> =>
    checked(
      api.post<PaperAccount>("/trading/paper/reset", undefined, NOW_OR_NOT_AT_ALL),
      isPaperAccount,
      "The reset account",
    ),

  /**
   * Close a paper trading position
   */
  closePaperPosition: (
    positionId: string,
  ): Promise<ApiResponse<{ realizedPL: number }>> =>
    checked(
      api.post<{ realizedPL: number }>(
        "/trading/paper/positions/close",
        { positionId },
        NOW_OR_NOT_AT_ALL,
      ),
      isClosedPosition,
      "The closed position",
    ),

  /**
   * Cancel a paper trading order
   */
  cancelPaperOrder: (orderId: string): Promise<ApiResponse<PaperOrder>> =>
    checked(
      api.delete<PaperOrder>(
        `/trading/paper/orders?id=${encodeURIComponent(orderId)}`,
        NOW_OR_NOT_AT_ALL,
      ),
      isPaperOrder,
      "The cancelled order",
    ),
};

export default tradingApi;
