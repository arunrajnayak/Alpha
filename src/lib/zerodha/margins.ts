import type { BrokerCashMetrics } from '../types';

function amount(value: unknown) {
  if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return null;
  return Number.isFinite(Number(value)) ? Number(value) : null;
}

interface Segment {
  enabled?: boolean;
  available?: { live_balance?: unknown; cash?: unknown; collateral?: unknown };
  utilised?: { debits?: unknown; holding_sales?: unknown };
  net?: unknown;
}

export function parseEquityMargins(response: Segment & { equity?: Segment }): BrokerCashMetrics {
  const equity = response?.equity ?? response;
  const liveBalance = amount(equity?.available?.live_balance);
  const rawCash = amount(equity?.available?.cash);
  const availableCash = liveBalance ?? rawCash;
  if (equity?.enabled === false || availableCash === null) throw Error('Equity funds unavailable');
  return {
    availableCash, rawCash, liveBalance, source: liveBalance === null ? 'cash' : 'live_balance',
    collateralMargin: amount(equity.available?.collateral), utilisedDebits: amount(equity.utilised?.debits),
    holdingSales: amount(equity.utilised?.holding_sales), net: amount(equity.net),
    lastUpdated: new Date().toISOString(),
  };
}
