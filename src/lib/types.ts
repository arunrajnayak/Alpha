export interface SectorAllocation {
  sector: string;
  value: number;
  allocation: number;
  count: number;
  dayChangePercent: number;
}

export type MarketCapCategory = 'Large' | 'Mid' | 'Small' | 'Micro' | 'Nano';

/**
 * Portfolio Holding - shared type for current holdings display
 * Matches the return shape of getPortfolioHoldings() in finance.ts
 */
export interface PortfolioHolding {
  symbol: string;
  quantity: number;
  invested: number;
  currentValue: number;
  price: number;
  pnl: number;
  pnlPercent: number;
  marketCap: number;
  marketCapCategory: MarketCapCategory;
  sector?: string;
  priceHistory?: { date: string; close: number }[];
  holdingPeriodDays?: number;
  upcomingDemerger?: { exDate: string; daysUntil: number };
}

/**
 * Historical Holding - for historical holdings display with realized/unrealized P&L breakdown
 * Matches the return shape of getHistoricalPortfolioHoldings() in finance.ts
 */
export interface HistoricalHoldingData {
  symbol: string;
  quantity: number;
  currentPrice: number;
  currentValue: number;
  invested: number;
  realizedPnl: number;
  unrealizedPnl: number;
  totalPnl: number;
  dividends: number;
}

/**
 * Rebalance Input Holding - used as input for rebalance calculations
 * Compatible with PortfolioHolding but with optional fields
 */
export interface RebalanceInputHolding {
  symbol: string;
  quantity: number;
  invested: number;
  currentValue: number;
  price: number;
  pnl: number;
  pnlPercent: number;
  marketCapCategory?: string;
  sector?: string;
}

/**
 * Zerodha Demat Holding shape
 */
export interface KiteDematHolding {
  symbol: string;
  exchange: string;
  isin: string;
  quantity: number;
  t1Quantity: number;
  realisedQuantity: number;
  authorisedQuantity: number;
  averagePrice: number;
  lastPrice: number;
  closePrice: number;
  pnl: number;
  pledgedQuantity: number;
  collateralQuantity: number;
  collateralType?: string;
  discrepancy: boolean;
}

/**
 * Item in the Demat vs Alpha reconciliation comparison
 */
export interface DematReconciliationItem {
  symbol: string;
  companyName?: string;
  alphaQty: number;
  dematQty: number; // total quantity in Zerodha (settled + T1 + T0 net)
  settledQty?: number; // settled quantity delivered to Demat
  deltaQty: number; // dematQty - alphaQty
  t1Qty: number;
  t0Qty?: number; // net CNC quantity traded today (T0) from Zerodha getTrades()
  pledgedQty: number;
  alphaAvgPrice: number;
  dematAvgPrice: number;
  currentPrice: number;
  alphaValue: number;
  dematValue: number;
  valueDiff: number;
  status: 'matched' | 'discrepancy' | 'missing_in_alpha' | 'missing_in_demat';
  potentialReason?: string;
}

/**
 * Aggregate summary for Demat reconciliation
 */
export interface DematReconciliationSummary {
  totalDematValue: number;
  totalAlphaValue: number;
  netDifferenceValue: number;
  totalDematStocks: number;
  totalAlphaStocks: number;
  matchedCount: number;
  discrepancyCount: number;
  missingInAlphaCount: number;
  missingInDematCount: number;
  totalT1Shares: number;
  totalT0Shares?: number;
  totalPledgedShares: number;
  lastSyncedAt: string;
}

export interface DematReconciliationResult {
  items: DematReconciliationItem[];
  summary: DematReconciliationSummary;
}

/**
 * Informational broker cash and margin metrics from Zerodha
 * (Strictly informational: NEVER factored into NAV or XIRR)
 */
export interface BrokerCashMetrics {
  availableCash: number;
  rawCash: number | null;
  source: 'live_balance' | 'cash';
  collateralMargin: number | null;
  liveBalance: number | null;
  utilisedDebits: number | null;
  holdingSales: number | null;
  net: number | null;
  lastUpdated: string;
}

/**
 * Rebalance Order Item for Zerodha CNC Limit Order Basket
 */
export interface RebalanceOrderItem {
  isBE?: boolean; // NSE series resolved during preflight, separate from the portfolio key
  symbol: string;
  exchange: 'NSE' | 'BSE';
  transactionType: 'BUY' | 'SELL';
  quantity: number;
  orderType: 'LIMIT';
  product: 'CNC';
  price: number; // Limit price (tick rounded per NSE/BSE slab)
  currentPrice: number;
  targetWeight?: number;
  currentQty?: number;
  targetQty?: number;
}

export interface RebalanceChargesBreakdown {
  brokerage: number; // ₹0 on Zerodha for equity delivery
  stt: number;
  exchangeTurnover: number;
  gst: number;
  sebiCharges: number;
  stampDuty: number;
  totalCharges: number;
}

export interface RebalancePreflightSummary {
  orders: RebalanceOrderItem[];
  totalBuyValue: number;
  totalSellValue: number;
  netCashImpact: number;
  requiredMargin: number | null;
  chargesSource: 'kite' | 'estimate';
  checkedAt: string;
  charges: RebalanceChargesBreakdown;
  hasActiveSession: boolean;
  kiteApiKey?: string;
}

// ============== Period Profit/Loss Contributors ==============

export type ContributorPeriodKey = 'WTD' | '7D' | 'MTD' | '30D' | 'YTD' | '1Y' | 'ALL';

export type StockPeriodActivity =
  | 'HELD'
  | 'NEW'
  | 'ADDED'
  | 'TRIMMED'
  | 'EXITED'
  | 'ROUND_TRIP';

export interface PeriodStockContributor {
  symbol: string;
  sector?: string;
  marketCapCategory?: MarketCapCategory;
  /** Pure mark-to-market trading P&L in period: endValue - startValue + sellsValue - buysValue */
  pnl: number;
  /** Capital exposed during the period: startValue + buysValue */
  capitalAtRisk: number;
  /** Stock period return % = (pnl / capitalAtRisk) * 100 */
  returnPct: number;
  /** Contribution to portfolio period return (percentage points) */
  portfolioImpactPct: number;
  startQty: number;
  endQty: number;
  startValue: number;
  endValue: number;
  buysValue: number;
  sellsValue: number;
  currentPrice: number;
  activity: StockPeriodActivity;
  status: 'HELD' | 'EXITED';
}

export interface PeriodContributorData {
  period: ContributorPeriodKey;
  label: string;
  startDate: string; // YYYY-MM-DD (IST)
  endDate: string;   // YYYY-MM-DD (IST)
  baselineDate: string | null; // YYYY-MM-DD (closing date before period start)
  hasData: boolean;
  totalPnl: number;
  totalGains: number;  // Sum of positive pnl
  totalLosses: number; // Sum of negative pnl (negative number)
  baselinePortfolioValue: number;
  endPortfolioValue: number;
  totalBuys: number;
  totalSells: number;
  gainersCount: number;
  losersCount: number;
  contributors: PeriodStockContributor[];
}

export interface PeriodContributorsResponse {
  isLive: boolean;
  marketStatus: 'OPEN' | 'PRE_OPEN' | 'CLOSED';
  effectiveEndDate: string; // YYYY-MM-DD (IST)
  lastUpdated: string; // ISO timestamp
  periods: Record<ContributorPeriodKey, PeriodContributorData>;
}


