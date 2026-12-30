'use client';

import { useEffect, useState } from 'react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import { ResponsiveTreeMap } from '@nivo/treemap';
import { getHeatmapColor, getHeatmapTextColor } from '@/components/portfolio/PortfolioHeatmap';
import AnimatedNumber from '@/components/ui/AnimatedNumber';
import { ActionButton, TextInput } from '@/components/ui/Controls';
import { Notice } from '@/components/ui/Notice';
import { Bar } from '@/components/ui/PageSkeleton';
import type { projectLive, projectMarket, projectDashboard } from '@/lib/pulse/projections';

type Live = ReturnType<typeof projectLive>;
type Market = ReturnType<typeof projectMarket>;
type History = ReturnType<typeof projectDashboard>;
type Quote = {
  symbol: string;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  weightPercent?: number | null;
};
type View = 'live' | 'market' | 'dashboard';

function Figure({ value, percent = false, tone = false }: { value: number | null; percent?: boolean; tone?: boolean }) {
  if (value === null) return <>—</>;
  return (
    <AnimatedNumber
      value={value}
      decimals={2}
      suffix={percent ? '%' : ''}
      className={tone && value !== 0 ? (value > 0 ? 'text-gain' : 'text-loss') : ''}
    />
  );
}

function Quotes({ rows, market }: { rows?: Quote[]; market: boolean }) {
  const [key, setKey] = useState<keyof Quote>('symbol');
  const [asc, setAsc] = useState(true);
  const [limit, setLimit] = useState(40);
  const [term, setTerm] = useState('');
  const columns: [keyof Quote, string][] = [
    ['symbol', 'Stock'],
    ['price', 'LTP'],
    ['change', 'Change'],
    ['changePercent', 'Move %'],
  ];
  if (!market) columns.push(['weightPercent', 'Weight']);
  const visible = (rows ?? [])
    .filter((row) => row.symbol.toLowerCase().includes(term.toLowerCase()))
    .sort((a, b) => {
      const x = a[key],
        y = b[key];
      if (x == null || y == null) return Number(x == null) - Number(y == null);
      return (asc ? 1 : -1) * (typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y));
    });
  return (
    <section className="glass-card panel-body min-w-0">
      <TextInput
        aria-label="Filter stocks"
        type="search"
        className="alpha-field mb-3"
        value={term}
        onChange={(e) => {
          setTerm(e.target.value);
          setLimit(40);
        }}
        placeholder="Search stocks"
      />
      <div className="overflow-auto max-h-[65dvh]">
        <table className="alpha-table w-full text-right text-xs sm:text-sm whitespace-nowrap">
          <thead className="sticky top-0 bg-card z-10">
            <tr>
              {columns.map(([id, label]) => (
                <th key={id} className="first:text-left p-2">
                  <button
                    onClick={() => {
                      setAsc(id === key ? !asc : id === 'symbol');
                      setKey(id);
                    }}
                  >
                    {label}
                    {key === id ? (asc ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!rows &&
              Array.from({ length: 6 }, (_, index) => (
                <tr key={index}>
                  {columns.map(([id]) => (
                    <td key={id} className="p-2">
                      <Bar className="h-4 animate-pulse" />
                    </td>
                  ))}
                </tr>
              ))}
            {visible.slice(0, limit).map((row) => (
              <tr key={row.symbol} className="border-t border-border-subtle">
                <td className="text-left p-2 font-medium">
                  <a className="hover:text-brand-highlight-text" href={'/stock/' + encodeURIComponent(row.symbol)}>
                    {row.symbol}
                  </a>
                </td>
                <td className="p-2">
                  <Figure value={row.price} />
                </td>
                <td className="p-2">
                  <Figure value={row.change} tone />
                </td>
                <td className="p-2">
                  <Figure value={row.changePercent} percent tone />
                </td>
                {!market && (
                  <td className="p-2">
                    <Figure value={row.weightPercent ?? null} percent />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length > limit && (
          <ActionButton variant="secondary" onPress={() => setLimit((n) => n + 40)}>
            Show more
          </ActionButton>
        )}
        {rows && !visible.length && <p className="py-5 text-center text-sm text-muted-foreground">No stocks</p>}
      </div>
    </section>
  );
}

function Movers({ live, market }: { live?: Live; market?: Market }) {
  const sorted =
    live?.holdings.filter((r) => r.changePercent !== null).sort((a, b) => b.changePercent! - a.changePercent!) ?? [];
  const data = market
    ? market.sectors.map((s) => ({ label: s.name, value: s.meanPercent }))
    : [
        ...sorted.filter((r) => r.changePercent! > 0).slice(0, 3),
        ...sorted
          .filter((r) => r.changePercent! < 0)
          .slice(-3)
          .reverse(),
      ].map((r) => ({ label: r.symbol, value: r.changePercent }));
  if (!data.length) return null;
  return (
    <section className="glass-card panel-body min-w-0">
      <h2 className="font-semibold mb-3">{market ? 'Sectors · Average change' : 'Top movers'}</h2>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {data.map(({ label, value }) => (
          <div key={label} className="shrink-0 grid gap-1 border-l border-border pl-3 first:border-0 first:pl-0 pr-3">
            <span className="text-xs text-muted-foreground">{label}</span>
            <Figure value={value} percent tone />
          </div>
        ))}
      </div>
    </section>
  );
}

function Allocation({ live }: { live?: Live }) {
  const children = (live?.holdings ?? [])
    .filter((r) => r.weightPercent != null)
    .map((row) => ({ id: row.symbol, value: row.weightPercent!, move: row.changePercent ?? undefined }));
  if (live && !children.length) return null;
  return (
    <section className="glass-card panel-body min-w-0">
      <h2 className="font-semibold">Allocation</h2>
      <div className="h-64 mt-3">
        {!live ? (
          <Bar className="h-full animate-pulse" />
        ) : (
          <ResponsiveTreeMap
            data={{ id: 'root', children }}
            identity="id"
            value="value"
            innerPadding={3}
            borderWidth={0}
            enableParentLabel={false}
            labelSkipSize={36}
            colors={(node) => getHeatmapColor((node.data as { move?: number }).move)}
            labelTextColor={(node) => getHeatmapTextColor((node.data as { move?: number }).move)}
            tooltip={({ node }) => (
              <div className="bg-card border border-border rounded-lg p-2 text-sm">
                {node.id} · {node.value.toFixed(2)}%
              </div>
            )}
          />
        )}
      </div>
    </section>
  );
}

function Performance({ history }: { history?: History }) {
  const latest = history?.at(-1);
  if (history && !latest) return <Notice severity="info">No performance history</Notice>;
  const metrics = [
    ['Daily return', latest?.returnPercent],
    ['Drawdown', latest?.drawdownPercent],
    ['XIRR', latest?.xirrPercent],
    ['CAGR', latest?.cagrPercent],
  ] as const;
  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {metrics.map(([label, value]) => (
          <div key={label} className="glass-card panel-body">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="text-xl font-semibold">
              {value === undefined ? <Bar className="animate-pulse h-7" /> : <Figure value={value} tone percent />}
            </div>
          </div>
        ))}
      </div>
      <section className="glass-card panel-body min-w-0">
        <h2 className="font-semibold">Performance · Base 100</h2>
        <div className="h-80 mt-3 text-xs">
          {!history ? (
            <Bar className="h-full animate-pulse" />
          ) : (
            <ResponsiveContainer>
              <LineChart data={history}>
                <XAxis dataKey="date" minTickGap={40} />
                <YAxis domain={['auto', 'auto']} width={48} />
                <Tooltip
                  contentStyle={{ background: 'var(--card)', borderColor: 'var(--border)' }}
                  formatter={(v) => Number(v).toFixed(2)}
                />
                <Legend />
                {['portfolio', 'nifty', 'momentum', 'midcap', 'smallcap', 'microcap'].map((key, i) => (
                  <Line
                    key={key}
                    dataKey={key}
                    stroke={
                      [
                        'var(--gain)',
                        'var(--accent-violet)',
                        'var(--accent-indigo)',
                        'var(--axis)',
                        'var(--loss)',
                        'var(--highlight)',
                      ][i]
                    }
                    strokeWidth={i ? 1 : 2}
                    dot={false}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>
    </>
  );
}

// Historical performance remains available during a broker outage.
function usePulseData<T>(name: View | null, interval = 60000) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!name) return;
    const controller = new AbortController();
    let timer: number;
    async function refresh() {
      let disabled = false;
      try {
        const response = await fetch('/api/pulse/' + name, { signal: controller.signal, cache: 'no-store' });
        disabled = response.status === 403;
        if (!response.ok) throw Error();
        const result: T = await response.json();
        if (controller.signal.aborted) return;
        setData(result);
        setError('');
      } catch {
        if (controller.signal.aborted) return;
        setData(undefined);
        setError(
          disabled
            ? 'Pulse data is disabled on this deployment.'
            : name === 'dashboard'
              ? 'Performance history unavailable.'
              : 'Market data unavailable.'
        );
      }
      if (!disabled) timer = window.setTimeout(refresh, interval);
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [name, retry, interval]);
  const notice = error && (
    <div className="flex flex-wrap gap-3">
      <Notice severity="info">{error}</Notice>
      <ActionButton
        variant="secondary"
        onPress={() => {
          setError('');
          setRetry((n) => n + 1);
        }}
      >
        Retry
      </ActionButton>
    </div>
  );
  return { data, error, notice };
}

export default function Pulse({ view }: { view: View }) {
  const quotes = usePulseData<Market | Live>(view === 'market' ? 'market' : 'live', view === 'live' ? 15000 : 60000);
  const performance = usePulseData<History>(view === 'dashboard' ? 'dashboard' : null);
  const live = quotes.data && 'holdings' in quotes.data ? quotes.data : undefined;
  const market = quotes.data && 'constituents' in quotes.data ? quotes.data : undefined;
  return (
    <div className="page-stack">
      {view === 'dashboard' && (performance.notice || <Performance history={performance.data} />)}
      {quotes.notice ? (
        quotes.error !== performance.error && quotes.notice
      ) : (
        <>
          {view !== 'dashboard' && (
            <section className="glass-card panel-body flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-lg font-semibold">
                {!live && !market ? (
                  <Bar className="w-40 h-6 animate-pulse" />
                ) : market ? (
                  <>
                    {market.name} · <Figure value={market.value} /> <Figure value={market.changePercent} percent tone />
                  </>
                ) : (
                  'Holdings · ' + live?.marketStatus
                )}
              </h1>
              <div className="flex gap-4 tabular-nums">
                <span className="text-gain">↑ {market?.advancing ?? live?.advances}</span>
                <span className="text-loss">↓ {market?.declining ?? live?.declines}</span>
              </div>
            </section>
          )}
          {view !== 'dashboard' && <Movers live={live} market={market} />}
          {view !== 'market' && <Allocation live={live} />}
          <Quotes
            market={view === 'market'}
            rows={market ? market.constituents.map((q) => ({ ...q, price: q.lastPrice })) : live?.holdings}
          />
        </>
      )}
    </div>
  );
}
