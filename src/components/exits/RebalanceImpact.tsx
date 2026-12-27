'use client';

import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  IconButton,
  ToggleButton,
  useMediaQuery,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import CompareArrows from '@mui/icons-material/CompareArrows';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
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
const money =
  (privacy: boolean) =>
  (n: number, signed = false) =>
    privacy ? '••••' : (signed && n > 0 ? '+' : '') + formatCurrency(n, 0, 2);

function Breakdown({ row, privacy }: { row: Row; privacy: boolean }) {
  const { result, exited, proceeds, capital } = row;
  const cash = money(privacy);
  return (
    <div className="space-y-3 bg-inset/40 p-3 text-xs sm:p-4">
      <h3 className="panel-title">Stocks exited</h3>
      {exited.map((stock) => (
        <div key={stock.symbol} className="flex flex-wrap justify-between gap-2">
          <strong>{stock.symbol}</strong>
          <span>
            {privacy ? '••••' : formatNumber(stock.qty)} × {cash(stock.price)} = {cash(stock.value)}
            {proceeds > 0 && ' · ' + formatNumber((stock.value / proceeds) * 100) + '% of basket'}
          </span>
        </div>
      ))}
      <h3 className="panel-title">Replacement performance</h3>
      {!result ? (
        <>
          <p>{row.added.map((s) => s.symbol).join(', ')}</p>
          <p className="text-caution-text">
            Missing or invalid prices for {row.missing.join(', ')}. Excluded from totals.
          </p>
        </>
      ) : (
        <>
          {result.details.map((d, i) => (
            <details key={i} className="rounded-lg border border-border bg-glass-fill">
              <summary className="cursor-pointer p-3">
                <strong>{d.symbol}</strong> · {d.sale === null ? 'Open through' : 'Sold'} {date(d.end)} ·{' '}
                {(Date.parse(d.end) - Date.parse(row.date)) / 86400000} days
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    { label: 'Buy price', value: cash(d.price) },
                    { label: d.sale === null ? 'Close' : 'Sell price', value: cash(d.priceAtEnd) },
                    { label: 'Compared', value: cash(d.amount) },
                    { label: 'New', value: percent(d.change), color: tone(d.change) },
                    { label: 'Old basket', value: percent(d.old), color: tone(d.old) },
                    { label: 'Impact', value: cash(d.impact, true), color: tone(d.impact) },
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
                      {b.symbol} · {cash(b.close)}
                    </span>
                    <span className={tone(b.change)}>{percent(b.change)}</span>
                  </div>
                ))}
              </div>
            </details>
          ))}
          <div className="flex flex-wrap justify-between gap-3 font-semibold">
            <span>
              Compared {cash(capital)} · {formatNumber(result.soldFraction * 100)}% sold
            </span>
            <span>New gain {cash(result.actual, true)}</span>
            <span>Retained gain {cash(result.retained, true)}</span>
            <span className={tone(result.impact)}>Impact {cash(result.impact, true)}</span>
          </div>
        </>
      )}
    </div>
  );
}

const columns = ['Date', 'Exited → Added', 'Old basket', 'New stocks', 'Advantage', 'Impact', 'Status'];
const grid = 'md:grid md:grid-cols-[1.3fr_1fr_1fr_1fr_1fr_1.3fr_1.1fr] md:items-center gap-2 p-3 text-right';
const status = (row: Row) => (!row.result ? 'Incomplete' : row.complete ? 'Completed' : 'In progress');
function sortValue(row: Row, index: number) {
  const r = row.result;
  return [row.date, row.exited.length, r?.old, r?.replacement, r?.advantage, r?.impact, status(row)][index];
}

function HistoryRow({ row, privacy }: { row: Row; privacy: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const r = row.result;
  const cash = money(privacy);
  return (
    <details
      onToggle={(event) => setExpanded(event.currentTarget.open)}
      className="group border-t border-border-subtle first:border-0"
    >
      <summary className={'grid grid-cols-2 cursor-pointer list-none hover:bg-glass-hover ' + grid}>
        <strong className="text-left">
          <span aria-hidden className="mr-1 inline-block group-open:rotate-90">
            ›
          </span>
          {date(row.date)}
        </strong>
        <span>
          <span className="md:hidden">Stocks </span>
          {row.exited.length} → {row.added.length}
        </span>
        {[r?.old, r?.replacement, r?.advantage, r?.impact].map((n, i) => (
          <span key={i} className="max-md:text-left">
            <span className="block text-muted-foreground md:hidden">{columns[i + 2]}</span>
            {n == null ? (
              '—'
            ) : (
              <b className={tone(n)}>{i === 3 ? cash(n, true) : percent(n, i === 2 ? ' pp' : '%')}</b>
            )}
          </span>
        ))}
        <span
          className={
            'rounded-md bg-glass-fill px-1 py-1 text-center ' +
            (!r ? 'text-caution-text' : row.complete ? 'text-muted-foreground' : 'text-primary-text')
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
  const [filter, setFilter] = useState('All');
  const [sort, setSort] = useState({ index: 0, direction: -1 });
  const { summary: s, rows } = report;
  const cash = money(privacy);
  const total = s.open + s.sold;
  const completed = s.wins + s.losses + s.ties;
  const visible = rows
    .filter((row) => filter === 'All' || status(row) === filter)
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
    <div className="space-y-4 text-sm tabular-nums wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Through {date(report.asOf)} · {rows.length} rebalances
        </span>
        <details className="max-w-prose">
          <summary className="cursor-pointer text-primary-text">How it’s calculated</summary>
          <p className="mt-2 leading-relaxed">
            We compare same-day replacements with keeping the exited stocks in their original sale
            proportions. We use the smaller of proceeds and purchases. Each sale uses your execution price and
            the old stocks’ closing prices that day. Open shares use the latest completed close. Oldest shares
            sell first. Later additions are excluded. Returns account for splits and bonuses and exclude fees,
            taxes and dividends. Impact sums estimated differences across switches. Success rate counts
            completed switches with positive impact.
          </p>
        </details>
      </div>
      {s.excluded > 0 && (
        <p role="status" className="text-caution-text">
          {s.excluded} incomplete {s.excluded === 1 ? 'comparison' : 'comparisons'} excluded. Expand for
          missing prices.
        </p>
      )}
      {s.excluded < rows.length && (
        <>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {['Total impact', 'Sold impact', 'Open impact', 'Success rate'].map((label, i) => {
              const value = [total, s.sold, s.open][i];
              return (
                <div key={label} className="rounded-xl border border-border bg-glass-fill p-3">
                  <div className="text-xs text-muted-foreground">{label}</div>
                  <div className={'mt-1 text-base font-bold sm:text-xl ' + (i === 3 ? '' : tone(value))}>
                    {i === 3
                      ? completed
                        ? formatNumber((s.wins * 100) / completed, 0, 1) + '%'
                        : '—'
                      : cash(value, true)}
                  </div>
                  {i === 3 && (
                    <div className="text-xs text-muted-foreground">
                      {s.wins} of {completed} completed
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <p>
            Replacements{' '}
            {Math.abs(total) < 0.005 ? (
              'matched the exited stocks'
            ) : (
              <>
                earned an estimated{' '}
                <strong className={tone(total)}>
                  {cash(Math.abs(total))} {total > 0 ? 'more' : 'less'}
                </strong>{' '}
                than keeping the exited stocks
              </>
            )}
            .
          </p>
        </>
      )}
      <SegmentedControl
        size="small"
        exclusive
        aria-label="Rebalance status"
        value={filter}
        onChange={(_, next) => next && setFilter(next)}
      >
        {['All', 'Completed', 'In progress'].map((f) => (
          <ToggleButton key={f} value={f}>
            {f}
          </ToggleButton>
        ))}
      </SegmentedControl>
      {!visible.length ? (
        <EmptyState title="No matching rebalances" />
      ) : (
        <div className="rounded-xl border border-border text-xs">
          <div className={'hidden sticky top-0 z-10 rounded-t-xl bg-card-alt text-muted-foreground ' + grid}>
            {columns.map((label, i) => (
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
            ))}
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
  const mobile = useMediaQuery('(max-width:767px)');
  const query = useRebalanceImpact(open);
  const close = () => setOpen(false);
  return (
    <>
      <Button variant="outlined" size="small" startIcon={<CompareArrows />} onClick={() => setOpen(true)}>
        Rebalance Impact
      </Button>
      <Dialog
        open={open}
        onClose={close}
        maxWidth="lg"
        fullWidth
        fullScreen={mobile}
        aria-labelledby="impact-title"
      >
        <DialogTitle id="impact-title" className="flex items-center justify-between gap-2">
          <span className="gradient-text font-bold">Rebalance Impact</span>
          <IconButton aria-label="Close rebalance impact" onClick={close}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ p: mobile ? 1.5 : 3 }}>
          {query.isError ? (
            <div role="alert">
              Couldn’t load comparisons. <Button onClick={() => query.refetch()}>Retry</Button>
            </div>
          ) : query.data ? (
            <ImpactHistory report={query.data} privacy={privacy} />
          ) : (
            <div role="status" className="space-y-4 motion-safe:animate-pulse">
              <span className="sr-only">Loading comparisons</span>
              <Bar className="h-24" />
              <Bar className="h-56" />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
