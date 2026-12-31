'use client';

import React, { useState, useRef, useCallback, useMemo, useId } from 'react';
import { motion } from 'motion/react';
import TableSkeleton from '@/components/ui/TableSkeleton';
import NextLink from 'next/link';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  getStockStatementAction,
  type StockFundamentalsBundle,
} from '@/app/actions/stock-details';
import type {
  FinancialStatementData,
  StatementPeriod,
  StatementType,
} from '@/lib/upstox/fundamentals';

interface FundamentalsSectionProps {
  symbol: string;
  isin: string | null;
  existingPeerSymbols: string[];
  bundle: StockFundamentalsBundle | null;
  loading: boolean;
}

const CHART_COLORS = ['var(--primary)', 'var(--gain)', 'var(--brand-highlight)', 'var(--warning-text)'];

export default function FundamentalsSection({
  symbol,
  isin,
  existingPeerSymbols,
  bundle,
  loading,
}: FundamentalsSectionProps) {
  const [statementTab, setStatementTab] = useState<'income' | 'balance' | 'cashflow'>('income');
  const [stmtType, setStmtType] = useState<StatementType>('consolidated');
  const [stmtPeriod, setStmtPeriod] = useState<StatementPeriod>('quarterly');
  const stmtTabPillId = useId();
  const stmtTypePillId = useId();
  const stmtPeriodPillId = useId();
  const [selectedStmt, setSelectedStmt] = useState<FinancialStatementData | null>();
  const activeStmt = selectedStmt === undefined ? bundle?.incomeStatement : selectedStmt;
  const [stmtLoading, setStmtLoading] = useState(false);
  const requestId = useRef(0);

  // Fetch alternate statement / type / period / fs=true on demand
  const loadStatement = useCallback(
    async (
      tab: 'income' | 'balance' | 'cashflow',
      type: StatementType,
      period: StatementPeriod,
      fs: boolean
    ) => {
      if (!isin) return;
      const id = ++requestId.current;
      if (tab === 'income' && type === 'consolidated' && period === 'quarterly' && !fs && bundle?.incomeStatement) {
        setSelectedStmt(undefined);
        setStmtLoading(false);
        return;
      }
      setStmtLoading(true);
      try {
        const res = await getStockStatementAction(isin, tab, {
          type,
          period: tab === 'income' ? period : undefined,
          fs,
        });
        if (id === requestId.current) setSelectedStmt(res);
      } catch {
        if (id === requestId.current) setSelectedStmt(null);
      } finally {
        if (id === requestId.current) setStmtLoading(false);
      }
    },
    [isin, bundle]
  );

  const handleStatementChange = (tab: 'income' | 'balance' | 'cashflow') => {
    setStatementTab(tab);
    loadStatement(tab, stmtType, stmtPeriod, false);
  };

  const handleTypeToggle = (type: StatementType) => {
    setStmtType(type);
    loadStatement(statementTab, type, stmtPeriod, false);
  };

  const handlePeriodToggle = (period: StatementPeriod) => {
    setStmtPeriod(period);
    loadStatement(statementTab, stmtType, period, false);
  };

  // Build Recharts dataset for financial statement
  const stmtChartData = useMemo(() => {
    if (!activeStmt || activeStmt.periods.length === 0 || activeStmt.rows.length === 0) return [];
    const numericRows = activeStmt.rows
      .filter(r => r.values.some(v => typeof v === 'number' && Number.isFinite(v)))
      .slice(0, 4);
    if (numericRows.length === 0) return [];
    return activeStmt.periods.map((period, idx) => {
      const point: Record<string, string | number> = { period };
      for (const r of numericRows) {
        const val = r.values[idx];
        point[r.label] = typeof val === 'number' ? val : 0;
      }
      return point;
    });
  }, [activeStmt]);

  const stmtChartKeys = useMemo(() => {
    if (!activeStmt) return [];
    return activeStmt.rows
      .filter(r => r.values.some(v => typeof v === 'number' && Number.isFinite(v)))
      .slice(0, 4)
      .map(r => r.label);
  }, [activeStmt]);

  // Shareholding chart series
  const shareholdingSeries = useMemo(() => {
    if (!bundle?.shareHoldings?.length) return [];
    return bundle.shareHoldings.slice(-8).map(p => ({
      period: p.period,
      Promoters: p.promoters ?? 0,
      FII: p.fii ?? 0,
      DII: p.dii ?? p.mutualFunds ?? 0,
      Public: p.public ?? 0,
    }));
  }, [bundle]);

  // Deduplicate Upstox competitors against local SectorMapping peers
  const extraCompetitors = useMemo(() => {
    if (!bundle?.competitors?.length) return [];
    const known = new Set(existingPeerSymbols.map(s => s.toUpperCase()));
    known.add(symbol.toUpperCase());
    return bundle.competitors.filter(c => {
      const sym = (c.symbol ?? '').toUpperCase();
      return sym && !known.has(sym);
    });
  }, [bundle, existingPeerSymbols, symbol]);

  if (!isin) {
    return (
      <div className="glass-card panel-body text-center py-10 text-sm text-muted-foreground">
        No ISIN found for <strong>{symbol}</strong>. Upstox Fundamentals require an equity ISIN.
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-2 sm:space-y-4">
        <div className="glass-card panel-body h-72 animate-pulse bg-card-alt/50" />
      </div>
    );
  }

  const hasAnyData = Boolean(
    bundle &&
      (bundle.profile?.company_profile ||
        bundle.profile?.description ||
        bundle.keyRatios?.length ||
        bundle.incomeStatement?.rows?.length ||
        bundle.shareHoldings?.length)
  );

  if (!hasAnyData) {
    return (
      <div className="glass-card panel-body text-center py-12 space-y-2">
        <h3 className="text-base font-bold text-foreground">Fundamentals Unavailable</h3>
        <p className="text-xs text-muted-foreground max-w-md mx-auto">
          Upstox Fundamentals API did not return financial data for <strong>{symbol}</strong> ({isin}).
          This is common for ETFs, recently listed stocks, or if the configured Upstox token lacks
          fundamentals API access.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2 sm:space-y-4">
      {/* 1. Financial Statements Explorer */}
      <div className="glass-card panel-body space-y-2 sm:space-y-4">
        <div className="stock-controls flex flex-col gap-1.5 sm:gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Statement type tabs */}
          <div className="grid grid-cols-3 gap-1 bg-muted/60 p-0.5 sm:p-1 rounded-xl border border-border-subtle sm:flex sm:w-fit">
            {([
              ['income', 'Income Statement'],
              ['balance', 'Balance Sheet'],
              ['cashflow', 'Cash Flow'],
            ] as const).map(([key, label]) => {
              const active = statementTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleStatementChange(key)}
                  className={`relative px-1 sm:px-3 py-0.5 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors leading-tight sm:whitespace-nowrap border border-transparent ${
                    active
                      ? 'text-primary-text'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={stmtTabPillId}
                      aria-hidden="true"
                      transition={{ type: 'spring', stiffness: 450, damping: 36 }}
                      className="absolute inset-0 rounded-lg bg-primary/20 border border-primary/30 pointer-events-none"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>

          {/* Right toggles */}
          <div className="flex flex-wrap items-center gap-1 sm:gap-2">
            <div className="flex items-center bg-muted/60 p-0.5 rounded-lg border border-border-subtle text-[11px]">
              {(['consolidated', 'standalone'] as const).map(t => {
                const active = stmtType === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleTypeToggle(t)}
                    className={`relative px-1 sm:px-2.5 py-1 rounded-md font-semibold capitalize transition-colors ${
                      active ? 'text-foreground' : 'text-dim hover:text-foreground'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={stmtTypePillId}
                        aria-hidden="true"
                        transition={{ type: 'spring', stiffness: 450, damping: 36 }}
                        className="absolute inset-0 rounded-md bg-glass-hover pointer-events-none"
                      />
                    )}
                    <span className="relative z-10">{t}</span>
                  </button>
                );
              })}
            </div>

            {statementTab === 'income' && (
              <div className="flex items-center bg-muted/60 p-0.5 rounded-lg border border-border-subtle text-[11px]">
                {(['yearly', 'quarterly'] as const).map(p => {
                  const active = stmtPeriod === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handlePeriodToggle(p)}
                      className={`relative px-1 sm:px-2.5 py-1 rounded-md font-semibold capitalize transition-colors ${
                        active ? 'text-foreground' : 'text-dim hover:text-foreground'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId={stmtPeriodPillId}
                          aria-hidden="true"
                          transition={{ type: 'spring', stiffness: 450, damping: 36 }}
                          className="absolute inset-0 rounded-md bg-glass-hover pointer-events-none"
                        />
                      )}
                      <span className="relative z-10">{p}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {stmtLoading ? (
          <div className="space-y-2 sm:space-y-4" role="status" aria-label="Loading financial statement">
            <div className="h-44 sm:h-60 rounded-xl bg-muted/40 animate-pulse" />
            <TableSkeleton rows={activeStmt?.rows.length || 5} cols={(activeStmt?.periods.length || 4) + 1} />
          </div>
        ) : !activeStmt || (activeStmt.rows.length === 0 && !activeStmt.fullStatement) ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            No {stmtType} {statementTab} statement returned by Upstox.
          </div>
        ) : (
          <div className="space-y-2 sm:space-y-4">
            {stmtChartData.length > 0 && (
              <div>
                <div className="h-44 sm:h-[240px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stmtChartData} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="color-mix(in srgb, var(--highlight) 5%, transparent)" vertical={false} />
                      <XAxis dataKey="period" tick={{ fill: 'var(--dim)', fontSize: 10 }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fill: 'var(--dim)', fontSize: 10 }} tickLine={false} axisLine={false} width={52} />
                      <Tooltip
                        cursor={{ fill: 'color-mix(in srgb, var(--highlight) 5%, transparent)', radius: 8 }}
                        formatter={v => `₹${Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr`}
                        contentStyle={{
                          backgroundColor: 'var(--tooltip)',
                          borderColor: 'var(--border)',
                          borderRadius: '0.75rem',
                          fontSize: '12px',
                        }}
                      />
                      {stmtChartKeys.map((key, idx) => (
                        <Bar key={key} dataKey={key} fill={CHART_COLORS[idx % CHART_COLORS.length]} radius={[4, 4, 0, 0]} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 mt-3">
                  {stmtChartKeys.map((key, idx) => (
                    <div key={key} className="flex items-center gap-2 opacity-75">
                      <span
                        className="w-6 h-1.5 rounded-full"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      <span className="text-[11px] font-medium tracking-wide text-subtle">{key}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeStmt.rows.length > 0 && (
              <div className="overflow-x-auto scroll-fade-x scroll-fade-[12px] max-sm:scroll-fade-s-[0px]">
                <table className="w-full text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-border text-dim text-[10px] uppercase tracking-wider">
                      <th className="text-left py-2 pr-4 font-semibold max-sm:sticky max-sm:left-0 max-sm:bg-card">Line Item</th>
                      {activeStmt.periods.map(p => (
                        <th key={p} className="text-right py-2 px-2.5 font-semibold whitespace-nowrap">{p}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {activeStmt.rows.map(r => (
                      <tr key={r.category} className="hover:bg-row-hover/60 transition-colors">
                        <td className="py-2 pr-4 font-semibold text-foreground sm:whitespace-nowrap max-sm:sticky max-sm:left-0 max-sm:bg-card max-sm:min-w-24 max-sm:max-w-28 max-sm:wrap-anywhere">{r.label}</td>
                        {r.values.map((val, idx) => {
                          const chg = r.changes[idx];
                          return (
                            <td key={idx} className="py-2 px-2.5 text-right whitespace-nowrap">
                              <div className="text-subtle font-medium">
                                {val === null ? '—' : typeof val === 'number' ? val.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : String(val)}
                              </div>
                              {typeof chg === 'number' && Number.isFinite(chg) && (
                                <div className={`text-[10px] ${chg >= 0 ? 'text-gain' : 'text-loss'}`}>
                                  {chg >= 0 ? '+' : ''}{chg.toFixed(1)}%
                                </div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 4. Shareholding Pattern (enhanced table with inline share bars & net change) */}
      {shareholdingSeries.length > 0 && (
        <div className="glass-card panel-body space-y-3">
          <h2 className="panel-title">Shareholding Pattern</h2>

          <div className="overflow-x-auto scroll-fade-x scroll-fade-[12px] max-sm:scroll-fade-s-[0px]">
            <table className="w-full text-xs tabular-nums">
              <thead>
                <tr className="text-dim text-[10px] uppercase tracking-wider border-b border-border-subtle">
                  <th className="text-left py-2 pr-4 font-semibold max-sm:sticky max-sm:left-0 max-sm:bg-card">Category</th>
                  {shareholdingSeries.map((p, idx) => {
                    const isLatest = idx === shareholdingSeries.length - 1;
                    return (
                      <th
                        key={p.period}
                        className={`text-right py-2 px-3 font-semibold whitespace-nowrap ${
                          isLatest ? 'text-foreground bg-highlight/[0.03] rounded-t-lg' : ''
                        }`}
                      >
                        {p.period}
                      </th>
                    );
                  })}
                  {shareholdingSeries.length >= 2 && (
                    <th className="text-right py-2 pl-3 font-semibold whitespace-nowrap">
                      Net ({shareholdingSeries.length}Q)
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {([
                  { key: 'Promoters', label: 'Promoters', dot: 'var(--primary)' },
                  { key: 'FII', label: 'FII / FPI', dot: 'var(--gain)' },
                  { key: 'DII', label: 'DII / MF', dot: 'var(--brand-highlight)' },
                  { key: 'Public', label: 'Public / Retail', dot: 'var(--warning-text)' },
                ] as const).map(row => {
                  const firstVal = shareholdingSeries[0][row.key];
                  const lastVal = shareholdingSeries[shareholdingSeries.length - 1][row.key];
                  const netDelta = lastVal - firstVal;
                  return (
                    <tr key={row.key} className="hover:bg-row-hover/60 transition-colors">
                      <td className="py-2.5 pr-3 sm:min-w-[155px] max-sm:sticky max-sm:left-0 max-sm:bg-card">
                        <div className="font-semibold text-foreground whitespace-nowrap">
                          {row.label}
                        </div>
                        <div className="mt-1.5 h-1.5 w-20 sm:w-28 rounded-full bg-highlight/10 overflow-hidden">
                          {lastVal > 0 && (
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{ width: `${Math.min(100, lastVal)}%`, backgroundColor: row.dot }}
                            />
                          )}
                        </div>
                      </td>
                      {shareholdingSeries.map((p, idx) => {
                        const isLatest = idx === shareholdingSeries.length - 1;
                        const val = p[row.key];
                        const prevVal = idx > 0 ? shareholdingSeries[idx - 1][row.key] : null;
                        const delta = prevVal !== null ? val - prevVal : null;
                        return (
                          <td
                            key={p.period}
                            className={`py-2.5 px-3 text-right whitespace-nowrap align-middle ${
                              isLatest ? 'bg-highlight/[0.03]' : ''
                            }`}
                          >
                            <div className={isLatest ? 'text-foreground font-bold' : 'text-subtle font-medium'}>
                              {val.toFixed(2)}%
                            </div>
                            <div className="text-[10px] h-3.5 leading-3.5 mt-0.5">
                              {delta !== null && Math.abs(delta) >= 0.01 ? (
                                <span className={`font-semibold ${delta >= 0 ? 'text-gain' : 'text-loss'}`}>
                                  {delta >= 0 ? '▲ +' : '▼ '}{delta.toFixed(2)}%
                                </span>
                              ) : idx > 0 ? (
                                <span className="text-dim">—</span>
                              ) : null}
                            </div>
                          </td>
                        );
                      })}
                      {shareholdingSeries.length >= 2 && (
                        <td className="py-2.5 pl-3 text-right whitespace-nowrap align-middle">
                          {Math.abs(netDelta) >= 0.01 ? (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                netDelta >= 0
                                  ? 'bg-success/10 text-gain border-success/25'
                                  : 'bg-destructive/10 text-loss border-destructive/25'
                              }`}
                            >
                              {netDelta >= 0 ? '+' : ''}{netDelta.toFixed(2)}%
                            </span>
                          ) : (
                            <span className="text-[10px] text-dim">0.00%</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. Extra Upstox Competitors (deduplicated against local SectorMapping peers) */}
      {extraCompetitors.length > 0 && (
        <div className="glass-card panel-body space-y-3">
          <h2 className="panel-title">Additional Industry Competitors</h2>
          <div className="flex flex-wrap gap-2">
            {extraCompetitors.map((c, idx) => (
              <NextLink
                key={`${c.symbol ?? idx}`}
                href={`/stock/${encodeURIComponent(c.symbol ?? '')}`}
                className="px-3 py-1.5 rounded-xl bg-glass-fill hover:bg-glass-hover border border-border text-xs font-semibold text-foreground transition-colors"
              >
                {c.symbol}
                {c.name && <span className="ml-1.5 text-muted-foreground font-normal">{c.name}</span>}
              </NextLink>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
