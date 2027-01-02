'use client';

import { usePhoneLayout } from '@/hooks/usePhoneLayout';
import { useState } from 'react';
import { Button } from '@heroui/react';
import { ChevronDown, CircleAlert, Info, Scale, Search } from 'lucide-react';
import { AlphaModal } from '@/components/ui/AlphaModal';
import { SegmentedControl, SegmentedOption } from '@/components/ui/SegmentedControl';
import EmptyState from '@/components/ui/EmptyState';
import { Bar } from '@/components/ui/PageSkeleton';
import { useRebalanceImpact } from '@/hooks/useQueries';
import type { ImpactReport } from '@/lib/finance/rebalance-impact';
import { formatCurrency, formatNumber } from '@/lib/format';

type Row = ImpactReport['rows'][number];
const tone = (n: number) => (n > 0 ? 'text-gain' : n < 0 ? 'text-loss' : 'text-muted-foreground');
const percent = (n: number, unit = '%') => (n > 0 ? '+' : '') + formatNumber(n * 100, 2, 2) + unit;
const dayFormat = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const date = (day: string) => dayFormat.format(new Date(day));
const money = (n: number, signed = false) =>
  (signed && n > 0 ? '+' : '') + formatCurrency(n, 0, 2);

function Breakdown({ row, privacy }: { row: Row; privacy: boolean }) {
  const { result, exited, proceeds, capital } = row;
  return (
    <div className="space-y-3 bg-inset/40 p-3 text-xs sm:p-4">
      <h3 className="panel-title">Stocks exited</h3>
      {exited.map((stock) => (
        <div key={stock.symbol} className="flex flex-wrap justify-between gap-2">
          <strong>{stock.symbol}</strong>
          <span>
            {!privacy && <>{formatNumber(stock.qty)} × {money(stock.price)} = {money(stock.value)}</>}
            {proceeds > 0 && (!privacy ? ' · ' : '') + formatNumber((stock.value / proceeds) * 100) + '% of basket'}
          </span>
        </div>
      ))}
      <h3 className="panel-title">Replacement performance</h3>
      {!result ? (
        <>
          <p>{row.added.map((s) => s.symbol).join(', ')}</p>
          <section className="rounded-lg border border-border bg-glass-fill p-3">
            <h4 className="font-semibold text-caution-text">Missing prices</h4>
            <p className="my-2 text-muted-foreground">
              Excluded from totals until every price is available for the same trading day.
            </p>
            {row.issues.map((issue) => (
              <div
                key={issue.symbol + issue.day}
                className="flex flex-wrap justify-between gap-2 border-t border-border-subtle py-2"
              >
                <strong>{issue.symbol}</strong>
                <span className="text-muted-foreground">{issue.reason}</span>
                <span>{date(issue.day)}</span>
              </div>
            ))}
          </section>
        </>
      ) : (
        <>
          {result.details.map((d, i) => (
            <details key={i} className="rounded-lg border border-border bg-glass-fill">
              <summary className="cursor-pointer p-3">
                <strong>{d.symbol}</strong> · {d.sale === null ? 'Open through' : 'Sold'} {date(d.end)} ·{' '}
                {(Date.parse(d.end) - Date.parse(row.date)) / 86400000} days
                {d.fromScreener && <span className="ml-2 text-muted-foreground">Screener close</span>}
                <div className={`mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 ${privacy ? 'lg:grid-cols-4' : 'lg:grid-cols-6'}`}>
                  {[
                    { label: 'Buy price', value: money(d.price) },
                    { label: d.sale === null ? 'Close' : 'Sell price', value: money(d.priceAtEnd) },
                    ...(!privacy ? [{ label: 'Compared', value: money(d.amount) }] : []),
                    { label: 'New', value: percent(d.change), color: tone(d.change) },
                    { label: 'Old basket', value: percent(d.old), color: tone(d.old) },
                    ...(!privacy ? [{ label: 'Impact', value: money(d.impact, true), color: tone(d.impact) }] : []),
                  ].map(({ label, value, color }) => (
                    <span key={label} className="text-muted-foreground">
                      {label}
                      <b className={'block ' + (color ?? 'text-foreground')}>{value}</b>
                    </span>
                  ))}
                </div>
              </summary>
              <div className="border-t border-border p-3 space-y-2">
                {d.factor !== 1 && <p>Share multiplier since purchase ×{formatNumber(d.factor)}</p>}
                <p className="text-muted-foreground">If retained through {date(d.end)}</p>
                {result.benchmarks[d.benchmarkIndex].benchmark.map((b) => (
                  <div key={b.symbol} className="flex flex-wrap justify-between gap-2">
                    <span>
                      {b.symbol} · {money(b.close)}
                      {b.factor !== 1 && <> × {formatNumber(b.factor)} shares</>}
                      {b.fromScreener && ' · Screener close'}
                    </span>
                    <span className={tone(b.change)}>{percent(b.change)}</span>
                  </div>
                ))}
              </div>
            </details>
          ))}
          {!privacy && (
            <div className="flex flex-wrap justify-between gap-3 font-semibold">
              <span>
                Compared {money(capital)} · {formatNumber(result.soldFraction * 100)}% sold
              </span>
              <span>New gain {money(result.actual, true)}</span>
              <span>Retained gain {money(result.retained, true)}</span>
              <span className={tone(result.impact)}>Impact {money(result.impact, true)}</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}

const columns = ['Date', 'Exited → Added', 'If retained', 'New stocks', 'Advantage', 'Impact', 'Status'];
const grid = (privacy: boolean) =>
  'gap-x-2 gap-y-2 px-2 py-2 md:gap-y-3 md:px-3 md:py-3 text-right md:items-center lg:px-4 ' +
  (privacy
    ? 'md:grid-cols-[1.45fr_1.1fr_1fr_1fr_1fr_1.15fr]'
    : 'md:grid-cols-[1.45fr_1.1fr_1fr_1fr_1fr_1.3fr_1.15fr]');
const status = (row: Row) => (!row.result ? 'Incomplete' : row.complete ? 'Completed' : 'In progress');
function sortValue(row: Row, index: number) {
  const r = row.result;
  return [row.date, row.exited.length, r?.old, r?.replacement, r?.advantage, r?.impact, status(row)][index];
}

function HistoryRow({ row, privacy }: { row: Row; privacy: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const r = row.result;
  return (
    <details
      onToggle={(event) => setExpanded(event.currentTarget.open)}
      className="group border-t border-border-subtle open:bg-glass-fill"
    >
      <summary className={`grid grid-cols-2 cursor-pointer list-none hover:bg-glass-hover ${grid(privacy)}`}>
        <strong className="flex items-center gap-1 text-left font-semibold">
          <ChevronDown
            aria-hidden
            className="size-4 -rotate-90 group-open:rotate-0 transition-transform text-muted-foreground"
          />
          {date(row.date)}
        </strong>
        <span className="text-muted-foreground">
          <span className="md:hidden">Stocks </span>
          {row.exited.length} → {row.added.length}
        </span>
        {!r ? (
          <span className={`col-span-2 text-left text-caution-text ${privacy ? 'md:col-span-3' : 'md:col-span-4'} md:text-center`}>
            {row.issues.length} missing {row.issues.length === 1 ? 'price' : 'prices'} ·{' '}
            {row.issues[0].symbol} · {date(row.issues[0].day)}
          </span>
        ) : (
          [r.old, r.replacement, r.advantage, r.impact].map((n, i) => {
            if (privacy && i === 3) return null;
            return (
              <span key={i} className="max-md:text-left">
                <span className="block text-muted-foreground md:hidden">{columns[i + 2]}</span>
                {n == null ? (
                  '—'
                ) : (
                  <b className={tone(n)}>{i === 3 ? money(n, true) : percent(n, i === 2 ? ' pp' : '%')}</b>
                )}
              </span>
            );
          })
        )}
        <span
          className={
            'w-fit justify-self-end rounded-md px-2 py-1 text-center text-[11px] font-medium ' +
            (!r
              ? 'bg-warning/10 text-caution-text'
              : row.complete
                ? 'bg-glass-fill text-muted-foreground'
                : 'bg-brand/10 text-primary-text')
          }
        >
          {status(row)}
        </span>
      </summary>
      {expanded && <Breakdown row={row} privacy={privacy} />}
    </details>
  );
}

export function ImpactHistory({ report, privacy }: { report: ImpactReport; privacy: boolean }) {
  const [search, setSearch] = useState('');
  const term = search.trim().toUpperCase();
  const [filter, setFilter] = useState('All');
  const [sort, setSort] = useState({ index: 0, direction: -1 });
  const { summary: s, rows } = report;
  const total = s.open + s.sold;
  const completed = s.wins + s.losses + s.ties;
  const visible = rows
    .filter((row) => filter === 'All' || status(row) === filter)
    .filter(
      (row) =>
        !term ||
        row.date.includes(term) ||
        [...row.exited, ...row.added].some((stock) => stock.symbol.includes(term)),
    )
    .sort((a, b) => {
      const x = sortValue(a, sort.index),
        y = sortValue(b, sort.index);
      if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined);
      return (x > y ? 1 : x < y ? -1 : 0) * sort.direction;
    });
  if (!rows.length)
    return (
      <EmptyState
        title="No rebalances yet"
        detail="Fully exit a stock and open a different position on the same trading day to see a comparison."
      />
    );
  return (
    <div className="space-y-4 text-sm text-foreground tabular-nums wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {rows.length - s.excluded} of {rows.length} rebalances included · Through {date(report.asOf)}
        </span>
        <details className="group open:w-full">
          <summary className="flex w-fit list-none items-center gap-1.5 font-medium text-primary-text">
            <Info className="size-3.5" aria-hidden />
            How it’s calculated
            <ChevronDown className="size-3.5 group-open:rotate-180" aria-hidden />
          </summary>
          <p className="mt-2 leading-relaxed">
            We compare same-day replacements with keeping the exited stocks in their original sale
            proportions. We use the smaller of proceeds and purchases. Each sale uses your execution price and
            the old stocks’ closing prices that day. Open shares use the latest completed close. Oldest shares
            sell first. Later additions are excluded. We use same-day portfolio closes, with verified screener
            closes for gaps. We restore historical prices to their trade-date units and apply split and bonus
            share multipliers once. A missing price excludes the entire rebalance. Returns exclude fees, taxes
            and dividends. Impact sums estimated differences across switches. Success rate counts completed
            switches with positive impact.
          </p>
        </details>
      </div>
      {s.excluded < rows.length && (
        <section className={`grid items-center gap-2 md:gap-4 rounded-xl border border-border bg-card p-2.5 md:p-4 ${privacy ? '' : 'md:grid-cols-[1.1fr_1fr]'} lg:gap-6 lg:p-5`}>
          {!privacy && (
            <div className="min-w-0">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Estimated impact
              </h3>
              <div className={'my-1 text-2xl font-bold sm:text-3xl ' + tone(total)}>{money(total, true)}</div>
              <p className="text-xs text-muted-foreground">
                {Math.abs(total) < 0.005
                  ? 'Replacements matched the exited stocks.'
                  : total > 0
                    ? 'Replacements outperformed the stocks you exited.'
                    : 'Keeping the exited stocks would have earned more.'}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border-subtle pt-3">
                {[
                  { label: 'Sold shares', amount: s.sold },
                  { label: 'Open shares', amount: s.open },
                ].map(({ label, amount }) => (
                  <div key={label}>
                    <div className="text-xs text-muted-foreground">{label}</div>
                    <strong className={tone(amount)}>{money(amount, true)}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className={privacy
            ? 'grid items-center gap-4 sm:grid-cols-[auto_1fr] sm:gap-8'
            : 'border-t border-border pt-4 md:border-l md:border-t-0 md:pl-5 md:pt-0'
          }>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Success rate
              </h3>
              <div className="mt-1 flex flex-wrap items-baseline gap-3">
                <strong className="text-3xl tracking-tight">
                  {completed ? formatNumber((s.wins * 100) / completed, 0, 1) + '%' : '—'}
                </strong>
                <span className="text-xs text-muted-foreground">{completed} completed</span>
              </div>
            </div>
            <div className={privacy ? '' : 'mt-4'}>
              <div aria-hidden className="flex h-2 overflow-hidden rounded-full bg-glass-fill">
                {[s.wins, s.ties, s.losses].map((n, i) => (
                  <span
                    key={i}
                    className={['bg-gain', 'bg-muted-foreground', 'bg-loss'][i]}
                    style={{ width: completed ? (n * 100) / completed + '%' : 0 }}
                  />
                ))}
              </div>
              <div className="mt-2 flex justify-between gap-2 text-xs font-medium">
                <span className="text-gain">{s.wins} helped</span>
                <span className="text-muted-foreground">{s.ties} tied</span>
                <span className="text-loss">{s.losses} hurt</span>
              </div>
            </div>
          </div>
        </section>
      )}
      {s.excluded > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/20 bg-warning/5 px-3 py-2 text-xs text-caution-text"
        >
          <span className="flex items-center gap-2">
            <CircleAlert className="size-4 shrink-0" aria-hidden />
            {s.excluded} {s.excluded === 1 ? 'rebalance excluded' : 'rebalances excluded'} due to missing
            prices.
          </span>
          <button
            type="button"
            className="ml-auto py-1 font-semibold underline underline-offset-4"
            onClick={() => {
              setSearch('');
              setFilter(filter === 'Incomplete' ? 'All' : 'Incomplete');
            }}
          >
            {filter === 'Incomplete' ? 'Show all' : 'Review missing prices'}
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          size="small"
          exclusive
          aria-label="Rebalance status"
          value={filter}
          onChange={(_, next) => next && setFilter(next)}
        >
          {['All', 'Completed', 'In progress', ...(s.excluded ? ['Incomplete'] : [])].map((f) => (
            <SegmentedOption key={f} value={f} className="max-[360px]:px-1.5 max-[360px]:text-[11px]">
              {f}
            </SegmentedOption>
          ))}
        </SegmentedControl>
        <label className="flex w-full items-center gap-2 rounded-lg border border-input bg-glass-fill px-3 focus-within:border-brand sm:w-56">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            type="search"
            aria-label="Search rebalances by symbol or date"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Symbol or YYYY-MM-DD"
            className="min-w-0 w-full bg-transparent py-2 text-xs outline-none placeholder:text-muted-foreground"
          />
        </label>
      </div>
      {!visible.length ? (
        <EmptyState title="No matching rebalances" />
      ) : (
        <div className="rounded-xl border border-border text-xs lg:text-[13px]">
          <div className={`hidden md:grid sticky top-0 z-10 rounded-t-xl border-b border-border bg-card-alt text-muted-foreground ${grid(privacy)}`}>
            {columns.map((label, i) => {
              if (privacy && i === 5) return null;
              return (
              <button
                key={label}
                type="button"
                className={'cursor-pointer hover:text-foreground ' + (i ? 'text-right' : 'text-left')}
                aria-label={'Sort by ' + label}
                onClick={() => setSort({ index: i, direction: i === sort.index ? -sort.direction : -1 })}
              >
                {label}
                {i === sort.index && (sort.direction === 1 ? ' ↑' : ' ↓')}
              </button>
              );
            })}
          </div>
          {visible.map((row) => (
            <HistoryRow key={row.date} row={row} privacy={privacy} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function RebalanceImpact({ privacy }: { privacy: boolean }) {
  const [open, setOpen] = useState(false);
  const mobile = usePhoneLayout();
  const query = useRebalanceImpact(open);
  const close = () => setOpen(false);
  return (
    <>
      <Button
        variant="outline"
        size="md"
        onPress={() => setOpen(true)}
        className="px-3.5 py-1.5 rounded-lg text-[0.8125rem] font-semibold whitespace-nowrap self-center shrink-0"
      >
        <Scale size={16} strokeWidth={2} aria-hidden />
        Rebalance Impact
      </Button>
      <AlphaModal
        open={open}
        onClose={close}
        size="lg"
        maxWidthClass={mobile ? undefined : 'max-w-5xl'}
        className="gap-0! p-0! [--foreground:var(--text-primary)]! max-md:rounded-none!"
        headerClassName="flex-row! items-center! px-4! md:px-6!"
        fullScreen={mobile}
        title={
          <>
            <Scale className="size-5 text-primary-text" aria-hidden />
            <span className="text-lg font-semibold">Rebalance Impact</span>
          </>
        }
        bodyClassName="text-foreground! px-4! pt-0! pb-4! md:px-6! md:pb-6! [&>*]:pt-4"
      >
        {query.isError ? (
          <div role="alert" className="flex items-center gap-3">
            Couldn’t load comparisons.{' '}
            <Button size="sm" variant="secondary" onPress={() => query.refetch()}>
              Retry
            </Button>
          </div>
        ) : query.data ? (
          <ImpactHistory report={query.data} privacy={privacy} />
        ) : (
          <div role="status" className="space-y-4 animate-pulse">
            <span className="sr-only">Loading comparisons</span>
            <Bar className="h-24" />
            <Bar className="h-56" />
          </div>
        )}
      </AlphaModal>
    </>
  );
}
