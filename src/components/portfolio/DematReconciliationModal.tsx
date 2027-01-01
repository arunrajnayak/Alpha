'use client';

import CountBadge from '@/components/ui/CountBadge';
import { useState, useMemo } from 'react';
import { Alert, Button, Chip, Spinner, Tabs, Tooltip } from '@heroui/react';
import { AlertCircle, Check, Landmark, RefreshCw, TriangleAlert } from 'lucide-react';
import TableSkeleton from '@/components/ui/TableSkeleton';
import { AlphaModal } from '@/components/ui/AlphaModal';
import { AnimatedRow, DirectionalView } from '@/components/ui/MotionPrimitives';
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
const TAB_ORDER: Record<TabType, number> = {
  all: 0,
  discrepancy: 1,
  missing_in_alpha: 2,
  missing_in_demat: 3,
  matched: 4,
};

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
  const [direction, setDirection] = useState(1);

  const filteredItems = useMemo(() => {
    if (!data?.items) return [];
    if (activeTab === 'all') return data.items;
    return data.items.filter((it) => it.status === activeTab);
  }, [data, activeTab]);

  const summary = data?.summary;
  const totalIssues =
    (summary?.discrepancyCount ?? 0) +
    (summary?.missingInAlphaCount ?? 0) +
    (summary?.missingInDematCount ?? 0);
  const hasDiscrepancy = totalIssues > 0;

  return (
    <AlphaModal
      open={open}
      onClose={onClose}
      fullScreen
      headerClassName="bg-card-alt/60 backdrop-blur-md py-3 px-4 sm:px-6 items-center"
      bodyClassName="scroll-fade-y scroll-fade-[16px] p-4 sm:p-6 flex flex-col gap-5"
      title={
        <div className="flex items-center gap-3 min-w-0">
          <div className="size-9 shrink-0 rounded-lg bg-warning/10 border border-warning/20 flex items-center justify-center text-warning">
            <Landmark className="size-4" aria-hidden />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-base sm:text-lg font-bold text-foreground">
                Zerodha Demat Reconciliation
              </span>
              {summary && (
                <Chip
                  size="sm"
                  variant="soft"
                  color={hasDiscrepancy ? 'danger' : 'success'}
                  className={`h-[22px] text-[10px] font-bold border px-2 rounded-full gap-1 ${
                    hasDiscrepancy
                      ? 'bg-destructive/15 text-loss border-destructive/30'
                      : 'bg-positive/15 text-positive-text border-positive/30'
                  }`}
                >
                  {hasDiscrepancy ? (
                    <TriangleAlert className="size-3" aria-hidden />
                  ) : (
                    <Check className="size-3" aria-hidden />
                  )}
                  <Chip.Label className="px-0">
                    {hasDiscrepancy ? `${totalIssues} Discrepancies` : '100% In Sync'}
                  </Chip.Label>
                </Chip>
              )}
              <Button
                size="sm"
                variant="outline"
                onPress={onRefresh}
                isDisabled={isLoading}
                className="ml-auto sm:ml-2 h-8 text-xs"
              >
                {isLoading ? (
                  <Spinner size="sm" color="current" />
                ) : (
                  <RefreshCw className="size-3.5" aria-hidden />
                )}
                Refresh Demat
              </Button>
            </div>
            <p className="text-xs font-normal text-muted-foreground mt-0.5">
              Comparing Alpha transaction ledger vs true Zerodha Demat holdings (diagnostic only)
            </p>
          </div>
        </div>
      }
    >
      {error && (
        <Alert status="danger" className="bg-destructive/10 text-loss border border-destructive/20 rounded-xl">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{error}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      {/* Summary Metrics Bar */}
      {summary && (
        <div
          className={`grid gap-2 sm:gap-3 ${
            privacyMode ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
          } alpha-group [&>*]:min-w-0 [&>*]:wrap-anywhere`}
        >
          {!privacyMode && (
            <>
              <div className="p-4 rounded-xl bg-muted/40 border border-highlight/[0.06]">
                <span className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wide">
                  Zerodha Demat Value
                </span>
                <div className="text-highlight text-lg font-bold mt-1 tabular-nums">
                  {formatCurrency(summary.totalDematValue)}
                </div>
                <span className="text-[11px] text-axis-secondary">
                  {summary.totalDematStocks} total Demat stocks
                </span>
              </div>

              <div className="p-4 rounded-xl bg-muted/40 border border-highlight/[0.06]">
                <span className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wide">
                  Alpha Tracked Value
                </span>
                <div className="text-primary-text text-lg font-bold mt-1 tabular-nums">
                  {formatCurrency(summary.totalAlphaValue)}
                </div>
                <span className="text-[11px] text-axis-secondary">
                  {summary.totalAlphaStocks} tracked in Alpha
                </span>
              </div>

              <div className="p-4 rounded-xl bg-muted/40 border border-highlight/[0.06]">
                <span className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wide">
                  Ledger Variance
                </span>
                <div
                  className={`text-lg font-bold mt-1 tabular-nums ${
                    Math.abs(summary.netDifferenceValue) < 1 ? 'text-positive-text' : 'text-warning-text'
                  }`}
                >
                  {(summary.netDifferenceValue >= 0 ? '+' : '') + formatCurrency(summary.netDifferenceValue)}
                </div>
                <span className="text-[11px] text-axis-secondary">
                  {Math.abs(summary.netDifferenceValue) < 1 ? 'Balanced' : 'Tracking discrepancy'}
                </span>
              </div>
            </>
          )}

          <div className="p-4 rounded-xl bg-muted/40 border border-highlight/[0.06]">
            <span className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wide">
              Matched Holdings
            </span>
            <div className="text-positive-text text-lg font-bold mt-1 tabular-nums">
              {summary.matchedCount}
            </div>
            <span className="text-[11px] text-axis-secondary">Exact quantity matches</span>
          </div>

          <div className="p-4 rounded-xl bg-muted/40 border border-highlight/[0.06]">
            <span className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wide">
              T+1 Unsettled Shares
            </span>
            <div
              className={`text-lg font-bold mt-1 tabular-nums ${
                summary.totalT1Shares > 0 ? 'text-chart-7-text' : 'text-axis'
              }`}
            >
              {summary.totalT1Shares}
            </div>
            <span className="text-[11px] text-axis-secondary">Pending depository credit</span>
          </div>

          <div className="p-4 rounded-xl bg-muted/40 border border-highlight/[0.06]">
            <span className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wide">
              Pledged Shares
            </span>
            <div
              className={`text-lg font-bold mt-1 tabular-nums ${
                summary.totalPledgedShares > 0 ? 'text-chart-11' : 'text-axis'
              }`}
            >
              {summary.totalPledgedShares}
            </div>
            <span className="text-[11px] text-axis-secondary">Collateral for margin</span>
          </div>
        </div>
      )}

      {/* Diagnostic Tabs */}
      {summary && (
        <Tabs
          selectedKey={activeTab}
          onSelectionChange={(key) => {
            const next = String(key) as TabType;
            setDirection(TAB_ORDER[next] >= TAB_ORDER[activeTab] ? 1 : -1);
            setActiveTab(next);
          }}
          className="w-full"
        >
          <Tabs.ListContainer className="border-b border-glass-edge overflow-x-auto scroll-fade-x scroll-fade-[12px]">
            <Tabs.List aria-label="Reconciliation filter" className="gap-1">
              <Tabs.Tab id="all" className="text-xs font-semibold whitespace-nowrap px-3 py-2">
                All <CountBadge>{data?.items.length ?? 0}</CountBadge>
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab
                id="discrepancy"
                className={`text-xs font-semibold whitespace-nowrap px-3 py-2 ${
                  summary.discrepancyCount > 0 ? 'text-loss' : ''
                }`}
              >
                Discrepancies <CountBadge>{summary.discrepancyCount}</CountBadge>
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="missing_in_alpha" className="text-xs font-semibold whitespace-nowrap px-3 py-2">
                Missing in Alpha <CountBadge>{summary.missingInAlphaCount}</CountBadge>
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="missing_in_demat" className="text-xs font-semibold whitespace-nowrap px-3 py-2">
                Missing in Demat <CountBadge>{summary.missingInDematCount}</CountBadge>
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="matched" className="text-xs font-semibold whitespace-nowrap px-3 py-2">
                Matched <CountBadge>{summary.matchedCount}</CountBadge>
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>
        </Tabs>
      )}

      {/* Content Table */}
      <DirectionalView viewKey={activeTab} direction={direction} className="flex-1 min-h-0">
        <div className="flex-1 min-h-[18rem] rounded-xl overflow-auto border border-glass-edge bg-card-alt/40 max-h-[60vh]">
          {isLoading ? (
            <div role="status" aria-label="Loading reconciliation">
              <TableSkeleton rows={8} cols={privacyMode ? 6 : 8} className="border-0 rounded-none" />
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-14 text-center text-axis-secondary">
              <Check className="size-8 mx-auto opacity-30" aria-hidden />
              <p className="mt-2 text-sm">No stocks in this filter view</p>
            </div>
          ) : (
            <table className="alpha-table min-w-[720px]">
              <thead>
                <tr>
                  <th scope="col">Stock</th>
                  {!privacyMode && <th scope="col" align="right">Alpha Qty</th>}
                  {!privacyMode && <th scope="col" align="right">Demat Qty</th>}
                  <th scope="col" align="right">Difference</th>
                  {!privacyMode && <th scope="col" align="right">Buy Avg (Alpha / Demat)</th>}
                  {!privacyMode && <th scope="col" align="right">LTP</th>}
                  {!privacyMode && <th scope="col" align="right">Value Delta</th>}
                  <th scope="col">Diagnostic Notes</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item) => {
                  const isMatch = item.status === 'matched';
                  const isDiscrepancy = item.status === 'discrepancy';
                  const isMissingAlpha = item.status === 'missing_in_alpha';
                  const isMissingDemat = item.status === 'missing_in_demat';

                  return (
                    <AnimatedRow key={item.symbol}>
                      <td>
                        <div className="flex flex-col">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-highlight text-[0.85rem]">{item.symbol}</span>
                            {!privacyMode && item.t1Qty > 0 && (
                              <Tooltip delay={150}>
                                <Tooltip.Trigger>
                                  <Chip size="sm" variant="soft" className="h-[18px] px-1.5 text-[10px] font-semibold bg-chart-7-text/15 text-chart-7-text rounded-full">
                                    <Chip.Label className="px-0">T1: {item.t1Qty}</Chip.Label>
                                  </Chip>
                                </Tooltip.Trigger>
                                <Tooltip.Content className="alpha-popover text-xs px-2.5 py-1.5">
                                  {item.t1Qty} shares bought recently, pending T+1 settlement into Demat
                                </Tooltip.Content>
                              </Tooltip>
                            )}
                            {!privacyMode && Boolean(item.t0Qty) && item.t0Qty !== 0 && (
                              <Tooltip delay={150}>
                                <Tooltip.Trigger>
                                  <Chip size="sm" variant="soft" className="h-[18px] px-1.5 text-[10px] font-semibold bg-primary/15 text-primary-text rounded-full">
                                    <Chip.Label className="px-0">T0: {item.t0Qty! > 0 ? `+${item.t0Qty}` : item.t0Qty}</Chip.Label>
                                  </Chip>
                                </Tooltip.Trigger>
                                <Tooltip.Content className="alpha-popover text-xs px-2.5 py-1.5">
                                  {item.t0Qty! > 0 ? `+${item.t0Qty}` : item.t0Qty} shares traded today (T0) on Zerodha
                                </Tooltip.Content>
                              </Tooltip>
                            )}
                            {!privacyMode && item.pledgedQty > 0 && (
                              <Tooltip delay={150}>
                                <Tooltip.Trigger>
                                  <Chip size="sm" variant="soft" className="h-[18px] px-1.5 text-[10px] font-semibold bg-chart-11/15 text-chart-11 rounded-full">
                                    <Chip.Label className="px-0">Pledged: {item.pledgedQty}</Chip.Label>
                                  </Chip>
                                </Tooltip.Trigger>
                                <Tooltip.Content className="alpha-popover text-xs px-2.5 py-1.5">
                                  {item.pledgedQty} shares pledged for margin collateral
                                </Tooltip.Content>
                              </Tooltip>
                            )}
                          </div>
                          <span className="text-dim text-[11px]">{item.companyName}</span>
                        </div>
                      </td>

                      {!privacyMode && (
                        <>
                          <td align="right" className="font-mono font-semibold text-ring">
                            {formatNumber(item.alphaQty)}
                          </td>
                          <td align="right">
                            <div className="flex flex-col items-end">
                              <span className="font-mono font-semibold text-foreground">
                                {formatNumber(item.dematQty)}
                              </span>
                              {(item.t1Qty > 0 || (item.t0Qty ?? 0) !== 0) && (
                                <span className="text-chart-7-text text-[10px] font-mono">
                                  {[
                                    item.settledQty !== undefined ? `${formatNumber(item.settledQty)} set.` : null,
                                    item.t1Qty > 0 ? `${formatNumber(item.t1Qty)} T1` : null,
                                    (item.t0Qty ?? 0) !== 0
                                      ? `${(item.t0Qty ?? 0) > 0 ? '+' : ''}${formatNumber(item.t0Qty ?? 0)} T0`
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </span>
                              )}
                            </div>
                          </td>
                        </>
                      )}

                      <td align="right">
                        {isMatch ? (
                          <Chip
                            size="sm"
                            variant="soft"
                            color="success"
                            className="h-5 px-2 text-[10px] bg-positive/10 text-positive-text font-bold rounded-full"
                          >
                            <Chip.Label className="px-0">Match</Chip.Label>
                          </Chip>
                        ) : (
                          <span
                            className={`font-mono font-bold ${
                              item.deltaQty > 0 ? 'text-positive-text' : 'text-loss'
                            }`}
                          >
                            {privacyMode
                              ? 'Mismatch'
                              : item.deltaQty > 0
                              ? `+${formatNumber(item.deltaQty)}`
                              : formatNumber(item.deltaQty)}
                          </span>
                        )}
                      </td>

                      {!privacyMode && (
                        <>
                          <td align="right">
                            <div className="flex flex-col items-end font-mono">
                              <span className="text-xs text-ring">{formatCurrency(item.alphaAvgPrice)}</span>
                              <span className="text-[11px] text-muted-foreground">
                                {formatCurrency(item.dematAvgPrice)} (Demat)
                              </span>
                            </div>
                          </td>
                          <td align="right" className="text-xs text-highlight font-mono">
                            {formatCurrency(item.currentPrice)}
                          </td>
                          <td
                            align="right"
                            className={`text-xs font-semibold font-mono ${
                              isMatch
                                ? 'text-axis-secondary'
                                : item.valueDiff >= 0
                                ? 'text-positive-text'
                                : 'text-loss'
                            }`}
                          >
                            {(item.valueDiff > 0 ? '+' : '') + formatCurrency(item.valueDiff)}
                          </td>
                        </>
                      )}

                      <td>
                        <div className="flex items-center gap-2">
                          {isDiscrepancy && (
                            <TriangleAlert className="size-3.5 text-warning-text shrink-0" aria-hidden />
                          )}
                          {isMissingAlpha && (
                            <AlertCircle className="size-3.5 text-chart-7-text shrink-0" aria-hidden />
                          )}
                          {isMissingDemat && (
                            <AlertCircle className="size-3.5 text-loss shrink-0" aria-hidden />
                          )}
                          {isMatch && item.t1Qty > 0 && (
                            <Check className="size-3.5 text-chart-7-text shrink-0" aria-hidden />
                          )}
                          <span
                            className={`text-xs ${
                              isMatch
                                ? item.t1Qty > 0
                                  ? 'text-chart-7-text'
                                  : 'text-axis-secondary'
                                : isDiscrepancy
                                ? 'text-warning-200'
                                : 'text-subtle'
                            }`}
                          >
                            {item.potentialReason || (isMatch ? 'All records in sync' : 'Review transaction history')}
                          </span>
                        </div>
                      </td>
                    </AnimatedRow>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </DirectionalView>
    </AlphaModal>
  );
}
