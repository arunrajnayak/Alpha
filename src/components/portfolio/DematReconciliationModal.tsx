'use client';

import { useState, useMemo } from 'react';
import { FullScreenDialog } from '@/components/ui/Dialog';
import { ActionButton } from '@/components/ui/Controls';
import { IconButton } from '@/components/ui/IconButton';
import { Notice } from '@/components/ui/Notice';
import { SegmentedControl, ToggleButton } from '@/components/ui/SegmentedControl';
import AnimatedNumber from '@/components/ui/AnimatedNumber';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faBuildingColumns,
  faXmark,
  faRotateRight,
  faTriangleExclamation,
  faCheck,
  faCircleExclamation,
} from '@fortawesome/free-solid-svg-icons';
import { formatCurrency, formatNumber } from '@/lib/format';
import type { DematReconciliationResult } from '@/lib/types';

interface DematReconciliationModalProps {
  open: boolean;
  onClose: () => void;
  data: DematReconciliationResult | null;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  privacyMode?: boolean;
}

type TabType = 'all' | 'discrepancy' | 'missing_in_alpha' | 'missing_in_demat' | 'matched';

export default function DematReconciliationModal({
  open,
  onClose,
  data,
  isLoading,
  error,
  onRefresh,
  privacyMode = false,
}: DematReconciliationModalProps) {
  const [activeTab, setActiveTab] = useState<TabType>('all');

  const filteredItems = useMemo(() => {
    if (!data?.items) return [];
    if (activeTab === 'all') return data.items;
    return data.items.filter((it) => it.status === activeTab);
  }, [data, activeTab]);

  const summary = data?.summary;
  const hasDiscrepancy =
    (summary?.discrepancyCount ?? 0) > 0 ||
    (summary?.missingInAlphaCount ?? 0) > 0 ||
    (summary?.missingInDematCount ?? 0) > 0;

  return (
    <FullScreenDialog
      open={open}
      title="Zerodha Demat Reconciliation"
      className="demat-dialog"
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <header className="page-toolbar flex-wrap border-b border-glass-edge bg-card-alt/60 px-4 py-3 backdrop-blur-md sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <FontAwesomeIcon
            icon={faBuildingColumns}
            className="rounded-lg border border-warning/20 bg-warning/10 p-2 text-warning"
          />
          <h2 className="text-lg font-bold">Zerodha Demat Reconciliation</h2>
          {summary && (
            <span
              className={`rounded-full border px-2 py-1 text-xs font-bold ${
                hasDiscrepancy
                  ? 'border-destructive/30 bg-destructive/15 text-loss'
                  : 'border-positive/30 bg-positive/15 text-positive-text'
              }`}
            >
              <FontAwesomeIcon icon={hasDiscrepancy ? faTriangleExclamation : faCheck} className="mr-1" />
              {hasDiscrepancy
                ? `${summary.discrepancyCount + summary.missingInAlphaCount + summary.missingInDematCount} discrepancies`
                : '100% in sync'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <ActionButton className="gap-2 border border-border" onPress={onRefresh} isDisabled={isLoading}>
            <FontAwesomeIcon icon={faRotateRight} className={isLoading ? 'animate-spin' : ''} /> Refresh Demat
          </ActionButton>
          <IconButton aria-label="Close reconciliation" onPress={onClose}>
            <FontAwesomeIcon icon={faXmark} />
          </IconButton>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-auto p-4 sm:p-6">
        {error && <Notice severity="error">{error}</Notice>}
        {summary && (
          <>
            <div className="panel-grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
              <Metric
                label="Zerodha Demat Value"
                detail={summary.totalDematStocks + ' Demat stocks'}
                color="var(--highlight)"
              >
                {privacyMode ? '••••••' : <Money value={summary.totalDematValue} />}
              </Metric>
              <Metric
                label="Alpha Tracked Value"
                detail={summary.totalAlphaStocks + ' tracked in Alpha'}
                color="var(--primary-text)"
              >
                {privacyMode ? '••••••' : <Money value={summary.totalAlphaValue} />}
              </Metric>
              <Metric
                label="Ledger Variance"
                detail={Math.abs(summary.netDifferenceValue) < 1 ? 'Balanced' : 'Tracking discrepancy'}
                color={Math.abs(summary.netDifferenceValue) < 1 ? 'var(--positive-text)' : 'var(--warning-text)'}
              >
                {privacyMode ? '••••••' : <Money value={summary.netDifferenceValue} signed />}
              </Metric>
              <Metric label="Matched Holdings" color="var(--positive-text)">
                <AnimatedNumber value={summary.matchedCount} />
              </Metric>
              <Metric
                label="T+1 Unsettled Shares"
                detail="Pending depository credit"
                color={summary.totalT1Shares > 0 ? 'var(--chart-7-text)' : 'var(--axis)'}
              >
                <AnimatedNumber value={summary.totalT1Shares} />
              </Metric>
              <Metric
                label="Pledged Shares"
                detail="Collateral for margin"
                color={summary.totalPledgedShares > 0 ? 'var(--chart-11)' : 'var(--axis)'}
              >
                <AnimatedNumber value={summary.totalPledgedShares} />
              </Metric>
            </div>
            <div className="shrink-0 overflow-x-auto">
              <SegmentedControl value={activeTab} onValueChange={setActiveTab} aria-label="Reconciliation status">
                <ToggleButton value="all">All ({data?.items.length ?? 0})</ToggleButton>
                <ToggleButton value="discrepancy">
                  <span className="text-loss">Discrepancies ({summary.discrepancyCount})</span>
                </ToggleButton>
                <ToggleButton value="missing_in_alpha">Missing in Alpha ({summary.missingInAlphaCount})</ToggleButton>
                <ToggleButton value="missing_in_demat">Missing in Demat ({summary.missingInDematCount})</ToggleButton>
                <ToggleButton value="matched">Matched ({summary.matchedCount})</ToggleButton>
              </SegmentedControl>
            </div>
          </>
        )}
        <div className="glass-card min-h-56 flex-1 overflow-auto">
          {isLoading && !data ? (
            <div role="status" className="p-12 text-center text-muted-foreground">
              Checking Demat holdings…
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground">No stocks in this filter</div>
          ) : (
            <table className="holdings-grid min-w-[960px]">
              <thead>
                <tr>
                  <th>Stock</th>
                  <th align="right">Alpha Qty</th>
                  <th align="right">Demat Qty</th>
                  <th align="right">Difference</th>
                  <th align="right">Buy Avg (Alpha / Demat)</th>
                  <th align="right">LTP</th>
                  <th align="right">Value Delta</th>
                  <th>Diagnostic Notes</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item) => {
                  const isMatch = item.status === 'matched';
                  const isDiscrepancy = item.status === 'discrepancy';
                  const isMissingAlpha = item.status === 'missing_in_alpha';
                  const isMissingDemat = item.status === 'missing_in_demat';

                  return (
                    <tr key={item.symbol}>
                      {/* Symbol & Name */}
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div style={{ fontWeight: 700, color: 'var(--highlight)', fontSize: '0.85rem' }}>
                              {item.symbol}
                            </div>
                            {item.t1Qty > 0 && (
                              <span title={`${item.t1Qty} shares bought recently, pending T+1 settlement into Demat`}>
                                <span
                                  className="rounded-full px-2"
                                  style={{
                                    height: 18,
                                    fontSize: '0.6rem',
                                    backgroundColor: 'color-mix(in srgb, var(--chart-7-text) 15%, transparent)',
                                    color: 'var(--chart-7-text)',
                                    fontWeight: 600,
                                  }}
                                >{`T1: ${item.t1Qty}`}</span>
                              </span>
                            )}
                            {Boolean(item.t0Qty) && item.t0Qty !== 0 && (
                              <span
                                title={`${item.t0Qty! > 0 ? `+${item.t0Qty}` : item.t0Qty} shares traded today (T0) on Zerodha`}
                              >
                                <span
                                  className="rounded-full px-2"
                                  style={{
                                    height: 18,
                                    fontSize: '0.6rem',
                                    backgroundColor: 'color-mix(in srgb, var(--primary) 15%, transparent)',
                                    color: 'var(--primary-text)',
                                    fontWeight: 600,
                                  }}
                                >{`T0: ${item.t0Qty! > 0 ? `+${item.t0Qty}` : item.t0Qty}`}</span>
                              </span>
                            )}
                            {item.pledgedQty > 0 && (
                              <span title={`${item.pledgedQty} shares pledged for margin collateral`}>
                                <span
                                  className="rounded-full px-2"
                                  style={{
                                    height: 18,
                                    fontSize: '0.6rem',
                                    backgroundColor: 'color-mix(in srgb, var(--chart-11) 15%, transparent)',
                                    color: 'var(--chart-11)',
                                    fontWeight: 600,
                                  }}
                                >{`Pledged: ${item.pledgedQty}`}</span>
                              </span>
                            )}
                          </div>
                          <div style={{ color: 'var(--dim)', fontSize: '0.7rem' }}>{item.companyName}</div>
                        </div>
                      </td>

                      {/* Alpha Qty */}
                      <td align="right">
                        <div style={{ fontFamily: 'monospace', fontWeight: 600, color: 'var(--ring)' }}>
                          {formatNumber(item.alphaQty)}
                        </div>
                      </td>

                      {/* Demat Qty */}
                      <td align="right">
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                          <div style={{ fontFamily: 'monospace', fontWeight: 600, color: 'var(--foreground)' }}>
                            {formatNumber(item.dematQty)}
                          </div>
                          {(item.t1Qty > 0 || (item.t0Qty ?? 0) !== 0) && (
                            <div style={{ color: 'var(--chart-7-text)', fontSize: '0.65rem', fontFamily: 'monospace' }}>
                              {[
                                item.settledQty !== undefined ? `${formatNumber(item.settledQty)} set.` : null,
                                item.t1Qty > 0 ? `${formatNumber(item.t1Qty)} T1` : null,
                                (item.t0Qty ?? 0) !== 0
                                  ? `${(item.t0Qty ?? 0) > 0 ? '+' : ''}${formatNumber(item.t0Qty ?? 0)} T0`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Difference */}
                      <td align="right">
                        {isMatch ? (
                          <span className="rounded-full bg-positive/10 px-2 py-1 text-xs font-bold text-positive-text">
                            Match
                          </span>
                        ) : (
                          <div
                            style={{
                              fontFamily: 'monospace',
                              fontWeight: 700,
                              color: item.deltaQty > 0 ? 'var(--positive-text)' : 'var(--loss)',
                            }}
                          >
                            {item.deltaQty > 0 ? `+${formatNumber(item.deltaQty)}` : formatNumber(item.deltaQty)}
                          </div>
                        )}
                      </td>

                      {/* Avg Price */}
                      <td align="right">
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--ring)', fontFamily: 'monospace' }}>
                            {privacyMode ? '•••' : formatCurrency(item.alphaAvgPrice)}
                          </div>
                          <div
                            style={{ fontSize: '0.7rem', color: 'var(--muted-foreground)', fontFamily: 'monospace' }}
                          >
                            {privacyMode ? '•••' : formatCurrency(item.dematAvgPrice)} (Demat)
                          </div>
                        </div>
                      </td>

                      {/* Current Price */}
                      <td align="right">
                        <div style={{ fontSize: '0.8rem', color: 'var(--highlight)', fontFamily: 'monospace' }}>
                          {privacyMode ? '•••' : formatCurrency(item.currentPrice)}
                        </div>
                      </td>

                      {/* Value Delta */}
                      <td align="right">
                        <div
                          style={{
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            fontFamily: 'monospace',
                            color: isMatch
                              ? 'var(--axis-secondary)'
                              : item.valueDiff >= 0
                                ? 'var(--positive-text)'
                                : 'var(--loss)',
                          }}
                        >
                          {privacyMode ? '••••••' : (item.valueDiff > 0 ? '+' : '') + formatCurrency(item.valueDiff)}
                        </div>
                      </td>

                      {/* Potential Reason / Diagnostic Notes */}
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {isDiscrepancy && (
                            <FontAwesomeIcon
                              icon={faTriangleExclamation}
                              style={{ color: 'var(--warning-text)', fontSize: '0.75rem', flexShrink: 0 }}
                            />
                          )}
                          {isMissingAlpha && (
                            <FontAwesomeIcon
                              icon={faCircleExclamation}
                              style={{ color: 'var(--chart-7-text)', fontSize: '0.75rem', flexShrink: 0 }}
                            />
                          )}
                          {isMissingDemat && (
                            <FontAwesomeIcon
                              icon={faCircleExclamation}
                              style={{ color: 'var(--loss)', fontSize: '0.75rem', flexShrink: 0 }}
                            />
                          )}
                          {isMatch && item.t1Qty > 0 && (
                            <FontAwesomeIcon
                              icon={faCheck}
                              style={{ color: 'var(--chart-7-text)', fontSize: '0.75rem', flexShrink: 0 }}
                            />
                          )}
                          <div
                            style={{
                              fontSize: '0.75rem',
                              color: isMatch
                                ? item.t1Qty > 0
                                  ? 'var(--chart-7-text)'
                                  : 'var(--axis-secondary)'
                                : isDiscrepancy
                                  ? 'var(--warning-200)'
                                  : 'var(--subtle)',
                            }}
                          >
                            {item.potentialReason || (isMatch ? 'All records in sync' : 'Review transaction history')}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </FullScreenDialog>
  );
}

function Money({ value, signed }: { value: number; signed?: boolean }) {
  return (
    <AnimatedNumber
      value={value}
      prefix={signed && value >= 0 ? '+' : undefined}
      formatOptions={{ style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 0 }}
    />
  );
}

function Metric({
  label,
  color,
  children,
  detail,
}: {
  label: string;
  color: string;
  children: React.ReactNode;
  detail?: string;
}) {
  return (
    <div className="min-w-0 overflow-x-auto rounded-lg border border-highlight/5 bg-muted/40 p-4 text-xs">
      <div className="font-semibold uppercase text-muted-foreground">{label}</div>
      <div className="mt-1 text-lg font-bold" style={{ color }}>
        {children}
      </div>
      {detail && <div className="text-axis-secondary">{detail}</div>}
    </div>
  );
}
