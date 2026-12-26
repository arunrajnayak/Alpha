'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import NextLink from 'next/link';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  getStockFundamentalsBundle,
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
}

function parseNumeric(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = val.replace(/[₹,%]/g, '').replace(/,/g, '').trim();
  const n = Number(cleaned);
  return cleaned !== '' && Number.isFinite(n) ? n : null;
}

const CHART_COLORS = ['var(--primary)', 'var(--gain)', 'var(--brand-highlight)', 'var(--warning-text)'];

export default function FundamentalsSection({
  symbol,
  isin,
  existingPeerSymbols,
}: FundamentalsSectionProps) {
  const [bundle, setBundle] = useState<StockFundamentalsBundle | null>(null);
  const [loading, setLoading] = useState(Boolean(isin));
  const [statementTab, setStatementTab] = useState<'income' | 'balance' | 'cashflow'>('income');
  const [stmtType, setStmtType] = useState<StatementType>('consolidated');
  const [stmtPeriod, setStmtPeriod] = useState<StatementPeriod>('yearly');
  const [showFullJson, setShowFullJson] = useState(false);
  const [activeStmt, setActiveStmt] = useState<FinancialStatementData | null>(null);
  const [stmtLoading, setStmtLoading] = useState(false);

  // Initial lazy fetch when Fundamentals tab mounts
  useEffect(() => {
    if (!isin) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getStockFundamentalsBundle(isin)
      .then(res => {
        if (cancelled) return;
        setBundle(res);
        setActiveStmt(res.incomeStatement);
      })
      .catch(() => {
        if (!cancelled) setBundle(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isin]);

  // Fetch alternate statement / type / period / fs=true on demand
  const loadStatement = useCallback(
    async (
      tab: 'income' | 'balance' | 'cashflow',
      type: StatementType,
      period: StatementPeriod,
      fs: boolean
    ) => {
      if (!isin) return;
      setStmtLoading(true);
      try {
        const res = await getStockStatementAction(isin, tab, {
          type,
          period: tab === 'income' ? period : undefined,
          fs,
        });
        setActiveStmt(res);
      } catch {
        setActiveStmt(null);
      } finally {
        setStmtLoading(false);
      }
    },
    [isin]
  );

  const handleStatementChange = (tab: 'income' | 'balance' | 'cashflow') => {
    setStatementTab(tab);
    setShowFullJson(false);
    if (tab === 'income' && stmtType === 'consolidated' && stmtPeriod === 'yearly' && bundle?.incomeStatement) {
      setActiveStmt(bundle.incomeStatement);
      return;
    }
    loadStatement(tab, stmtType, stmtPeriod, false);
  };

  const handleTypeToggle = (type: StatementType) => {
    setStmtType(type);
    loadStatement(statementTab, type, stmtPeriod, showFullJson);
  };

  const handlePeriodToggle = (period: StatementPeriod) => {
    setStmtPeriod(period);
    loadStatement(statementTab, stmtType, period, showFullJson);
  };

  const handleToggleFullStatement = () => {
    const next = !showFullJson;
    setShowFullJson(next);
    loadStatement(statementTab, stmtType, stmtPeriod, next);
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
  }, [bundle?.shareHoldings]);

  const latestHolding = bundle?.shareHoldings?.at(-1) ?? null;
  const prevHolding = bundle?.shareHoldings && bundle.shareHoldings.length >= 2
    ? bundle.shareHoldings[bundle.shareHoldings.length - 2]
    : null;

  // Deduplicate Upstox competitors against local SectorMapping peers
  const extraCompetitors = useMemo(() => {
    if (!bundle?.competitors?.length) return [];
    const known = new Set(existingPeerSymbols.map(s => s.toUpperCase()));
    known.add(symbol.toUpperCase());
    return bundle.competitors.filter(c => {
      const sym = (c.symbol ?? '').toUpperCase();
      return sym && !known.has(sym);
    });
  }, [bundle?.competitors, existingPeerSymbols, symbol]);

  if (!isin) {
    return (
      <div className="glass-card panel-body text-center py-10 text-sm text-muted-foreground">
        No ISIN found for <strong>{symbol}</strong>. Upstox Fundamentals require an equity ISIN.
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="glass-card panel-body h-28 animate-pulse bg-card-alt/50" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="glass-card h-24 animate-pulse bg-card-alt/50" />
          ))}
        </div>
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
    <div className="space-y-4">
      {/* 1. Company Profile */}
      {bundle?.profile && (bundle.profile.company_profile || bundle.profile.description || bundle.profile.sector) && (
        <div className="glass-card panel-body space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="panel-title">About {symbol}</h2>
            {bundle.profile.sector && (
              <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-glass-fill border border-border text-subtle">
                {bundle.profile.sector}
                {bundle.profile.industry ? ` · ${bundle.profile.industry}` : ''}
              </span>
            )}
          </div>
          {(bundle.profile.company_profile || bundle.profile.description) && (
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              {bundle.profile.company_profile || bundle.profile.description}
            </p>
          )}
        </div>
      )}

      {/* 2. Key Ratios vs Sector Benchmarks */}
      {bundle?.keyRatios && bundle.keyRatios.length > 0 && (
        <div className="glass-card panel-body space-y-3">
          <div>
            <h2 className="panel-title">Key Ratios vs Sector</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Source: Upstox Company Fundamentals API ({isin})
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {bundle.keyRatios.map(r => {
              const comp = parseNumeric(r.company_value);
              const sect = parseNumeric(r.sector_value);
              const isValuation = /P\/E|P\/B|EV/i.test(r.name);
              const better =
                comp !== null && sect !== null
                  ? isValuation
                    ? comp <= sect
                    : comp >= sect
                  : null;
              const ratioMax = Math.max(Math.abs(comp ?? 0), Math.abs(sect ?? 0), 1);

              return (
                <div
                  key={r.name}
                  className="rounded-xl bg-muted/40 border border-highlight/[0.06] px-3 py-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-dim">
                      {r.name}
                    </span>
                    {better !== null && (
                      <span
                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                          better ? 'bg-success/15 text-gain' : 'bg-warning/15 text-warning-text'
                        }`}
                      >
                        {isValuation ? (better ? 'Cheaper' : 'Richer') : better ? 'Higher' : 'Lower'}
                      </span>
                    )}
                  </div>
                  <div className="text-base font-bold tabular-nums text-foreground leading-none">
                    {r.company_value || '—'}
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-dim tabular-nums">
                      <span>Sector</span>
                      <span>{r.sector_value || '—'}</span>
                    </div>
                    {comp !== null && sect !== null && (
                      <div className="space-y-0.5">
                        <div className="h-1.5 rounded-full bg-raised overflow-hidden">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${Math.min(100, (Math.abs(comp) / ratioMax) * 100)}%` }}
                          />
                        </div>
                        <div className="h-1 rounded-full bg-raised overflow-hidden">
                          <div
                            className="h-full rounded-full bg-dim/70"
                            style={{ width: `${Math.min(100, (Math.abs(sect) / ratioMax) * 100)}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. Financial Statements Explorer */}
      <div className="glass-card panel-body space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          {/* Statement type tabs */}
          <div className="flex items-center gap-1 bg-raised/60 p-1 rounded-xl border border-border-subtle w-fit">
            {([
              ['income', 'Income Statement'],
              ['balance', 'Balance Sheet'],
              ['cashflow', 'Cash Flow'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => handleStatementChange(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  statementTab === key
                    ? 'bg-primary/20 text-primary-text border border-primary/30'
                    : 'text-muted-foreground hover:text-foreground border border-transparent'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Right toggles */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-raised/60 p-0.5 rounded-lg border border-border-subtle text-[11px]">
              {(['consolidated', 'standalone'] as const).map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleTypeToggle(t)}
                  className={`px-2.5 py-1 rounded-md font-semibold capitalize transition-colors ${
                    stmtType === t ? 'bg-glass-hover text-foreground' : 'text-dim hover:text-foreground'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {statementTab === 'income' && (
              <div className="flex items-center bg-raised/60 p-0.5 rounded-lg border border-border-subtle text-[11px]">
                {(['yearly', 'quarterly'] as const).map(p => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handlePeriodToggle(p)}
                    className={`px-2.5 py-1 rounded-md font-semibold capitalize transition-colors ${
                      stmtPeriod === p ? 'bg-glass-hover text-foreground' : 'text-dim hover:text-foreground'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleToggleFullStatement}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                showFullJson
                  ? 'bg-brand-secondary/20 text-brand-secondary-light border-brand-secondary/30'
                  : 'bg-glass-fill text-muted-foreground border-border hover:text-foreground'
              }`}
            >
              {showFullJson ? 'Hide Full Statement' : 'Full Statement'}
            </button>
          </div>
        </div>

        {stmtLoading ? (
          <div className="h-60 rounded-xl bg-muted/40 animate-pulse" />
        ) : !activeStmt || (activeStmt.rows.length === 0 && !activeStmt.fullStatement) ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            No {stmtType} {statementTab} statement returned by Upstox.
          </div>
        ) : (
          <div className="space-y-4">
            {stmtChartData.length > 0 && (
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stmtChartData} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="color-mix(in srgb, var(--highlight) 5%, transparent)" vertical={false} />
                    <XAxis dataKey="period" tick={{ fill: 'var(--dim)', fontSize: 10 }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fill: 'var(--dim)', fontSize: 10 }} tickLine={false} axisLine={false} width={52} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--tooltip)',
                        borderColor: 'var(--border)',
                        borderRadius: '0.75rem',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    {stmtChartKeys.map((key, idx) => (
                      <Bar key={key} dataKey={key} fill={CHART_COLORS[idx % CHART_COLORS.length]} radius={[4, 4, 0, 0]} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {activeStmt.rows.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-border text-dim text-[10px] uppercase tracking-wider">
                      <th className="text-left py-2 pr-4 font-semibold">Line Item</th>
                      {activeStmt.periods.map(p => (
                        <th key={p} className="text-right py-2 px-2.5 font-semibold whitespace-nowrap">{p}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {activeStmt.rows.map(r => (
                      <tr key={r.category} className="hover:bg-row-hover/60 transition-colors">
                        <td className="py-2 pr-4 font-semibold text-foreground whitespace-nowrap">{r.label}</td>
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

            {showFullJson && Boolean(activeStmt.fullStatement) && (
              <details open className="rounded-xl bg-inset/60 border border-border-subtle p-3">
                <summary className="text-xs font-semibold text-subtle cursor-pointer mb-2">
                  Detailed Line Items (fs=true)
                </summary>
                <pre className="text-[11px] text-muted-foreground overflow-x-auto max-h-80 leading-relaxed">
                  {JSON.stringify(activeStmt.fullStatement, null, 2)}
                </pre>
              </details>
            )}
          </div>
        )}
      </div>

      {/* 4. Shareholding Pattern */}
      {shareholdingSeries.length > 0 && (
        <div className="glass-card panel-body space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="panel-title">Shareholding Pattern</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Quarterly equity ownership distribution (%)
              </p>
            </div>
            {latestHolding && (
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-glass-fill border border-border text-subtle">
                Latest: {latestHolding.period}
              </span>
            )}
          </div>

          {latestHolding && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {([
                { label: 'Promoters', val: latestHolding.promoters, prev: prevHolding?.promoters, color: 'text-primary-text' },
                { label: 'FII / FPI', val: latestHolding.fii, prev: prevHolding?.fii, color: 'text-gain' },
                { label: 'DII / MF', val: latestHolding.dii ?? latestHolding.mutualFunds, prev: prevHolding?.dii ?? prevHolding?.mutualFunds, color: 'text-brand-highlight-light' },
                { label: 'Public / Retail', val: latestHolding.public, prev: prevHolding?.public, color: 'text-warning-text' },
              ]).map(item => {
                const delta =
                  item.val !== undefined && item.prev !== undefined ? item.val - item.prev : null;
                return (
                  <div key={item.label} className="rounded-xl bg-muted/40 border border-highlight/[0.06] px-3 py-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">{item.label}</div>
                    <div className={`text-base font-bold tabular-nums ${item.color}`}>
                      {item.val !== undefined ? `${item.val.toFixed(2)}%` : '—'}
                    </div>
                    {delta !== null && Math.abs(delta) >= 0.01 && (
                      <div className={`text-[10px] font-semibold tabular-nums ${delta >= 0 ? 'text-gain' : 'text-loss'}`}>
                        {delta >= 0 ? '▲ +' : '▼ '}{delta.toFixed(2)}% QoQ
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={shareholdingSeries} margin={{ top: 12, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="color-mix(in srgb, var(--highlight) 5%, transparent)" vertical={false} />
                <XAxis dataKey="period" tick={{ fill: 'var(--dim)', fontSize: 10 }} tickLine={false} axisLine={false} />
                <YAxis
                  domain={[
                    (min: number) => Math.max(0, Math.floor(min - 2)),
                    (max: number) => Math.min(100, Math.ceil(max + 2)),
                  ]}
                  tick={{ fill: 'var(--dim)', fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={v => `${v}%`}
                />
                <Tooltip
                  cursor={{ stroke: 'color-mix(in srgb, var(--highlight) 18%, transparent)', strokeWidth: 1, strokeDasharray: '3 3' }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const idx = shareholdingSeries.findIndex(p => p.period === label);
                    const prev = idx > 0 ? shareholdingSeries[idx - 1] : null;
                    return (
                      <div className="bg-tooltip/95 border border-border rounded-xl px-3 py-2.5 shadow-xl backdrop-blur-md text-xs space-y-1.5 min-w-[165px]">
                        <div className="text-[11px] font-semibold text-muted-foreground">{String(label)}</div>
                        {payload.map(entry => {
                          const key = String(entry.dataKey) as 'Promoters' | 'FII' | 'DII' | 'Public';
                          const val = Number(entry.value ?? 0);
                          const delta = prev ? val - prev[key] : null;
                          return (
                            <div key={key} className="flex items-center justify-between gap-3 tabular-nums">
                              <span className="flex items-center gap-1.5 text-subtle">
                                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: String(entry.color) }} />
                                {key}
                              </span>
                              <span className="flex items-center gap-1.5">
                                <span className="font-bold text-foreground">{val.toFixed(2)}%</span>
                                {delta !== null && Math.abs(delta) >= 0.01 && (
                                  <span className={`text-[10px] font-semibold ${delta >= 0 ? 'text-gain' : 'text-loss'}`}>
                                    {delta >= 0 ? '+' : ''}{delta.toFixed(2)}
                                  </span>
                                )}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="Promoters" stroke="var(--primary)" strokeWidth={2} dot={{ r: 3.5, strokeWidth: 1.5, fill: 'var(--card-alt)' }} activeDot={{ r: 5 }} />
                <Line type="monotone" dataKey="FII" stroke="var(--gain)" strokeWidth={2} dot={{ r: 3.5, strokeWidth: 1.5, fill: 'var(--card-alt)' }} activeDot={{ r: 5 }} />
                <Line type="monotone" dataKey="DII" stroke="var(--brand-highlight)" strokeWidth={2} dot={{ r: 3.5, strokeWidth: 1.5, fill: 'var(--card-alt)' }} activeDot={{ r: 5 }} />
                <Line type="monotone" dataKey="Public" stroke="var(--warning-text)" strokeWidth={2} dot={{ r: 3.5, strokeWidth: 1.5, fill: 'var(--card-alt)' }} activeDot={{ r: 5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Compact quarterly table with explicit QoQ change */}
          <div className="overflow-x-auto pt-1 border-t border-border-subtle">
            <table className="w-full text-xs tabular-nums">
              <thead>
                <tr className="text-dim text-[10px] uppercase tracking-wider border-b border-border-subtle">
                  <th className="text-left py-2 pr-4 font-semibold">Category</th>
                  {shareholdingSeries.map(p => (
                    <th key={p.period} className="text-right py-2 px-2.5 font-semibold whitespace-nowrap">{p.period}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {([
                  { key: 'Promoters', label: 'Promoters', dot: 'var(--primary)' },
                  { key: 'FII', label: 'FII / FPI', dot: 'var(--gain)' },
                  { key: 'DII', label: 'DII / MF', dot: 'var(--brand-highlight)' },
                  { key: 'Public', label: 'Public / Retail', dot: 'var(--warning-text)' },
                ] as const).map(row => (
                  <tr key={row.key} className="hover:bg-row-hover/60 transition-colors">
                    <td className="py-2 pr-4 font-semibold text-foreground whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: row.dot }} />
                        {row.label}
                      </span>
                    </td>
                    {shareholdingSeries.map((p, idx) => {
                      const val = p[row.key];
                      const prevVal = idx > 0 ? shareholdingSeries[idx - 1][row.key] : null;
                      const delta = prevVal !== null ? val - prevVal : null;
                      return (
                        <td key={p.period} className="py-2 px-2.5 text-right whitespace-nowrap">
                          <div className="text-subtle font-medium">{val.toFixed(2)}%</div>
                          {delta !== null && Math.abs(delta) >= 0.01 && (
                            <div className={`text-[10px] font-semibold ${delta >= 0 ? 'text-gain' : 'text-loss'}`}>
                              {delta >= 0 ? '▲ +' : '▼ '}{delta.toFixed(2)}%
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
