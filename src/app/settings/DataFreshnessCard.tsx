'use client';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faDatabase, faCheckCircle, faTimesCircle, faExclamationTriangle } from '@fortawesome/free-solid-svg-icons';
import type { LastCronRun } from '@/app/actions/screener';

interface DataFreshnessProps {
  freshness: {
    latestPriceDate: string | null;
    priceCount: number;
    latestRankDate: { filtered: string | null; all: string | null };
    rankCount: { filtered: number; all: number };
    totalPriceDates: number;
    totalRankDates: number;
    lastCronRun: LastCronRun | null;
  };
}

function formatDate(d: string | null): string {
  if (!d) return '—';
  try {
    return new Date(d + 'T12:00:00Z').toLocaleDateString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  } catch { return d; }
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric', month: 'short',
      hour: '2-digit', minute: '2-digit', hour12: true,
      timeZone: 'Asia/Kolkata',
    });
  } catch { return iso; }
}

function FreshnessRow({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex items-baseline justify-between py-2 border-b border-highlight/[0.06] last:border-0">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="text-right">
        <span className="text-sm font-semibold text-foreground tabular-nums">{value}</span>
        {sub && <span className="text-[10px] text-dim ml-1.5">{sub}</span>}
      </div>
    </div>
  );
}

function CronStatusBadge({ run }: { run: LastCronRun }) {
  const hasErrors = (run.errors?.length ?? 0) > 0 || !!run.details;
  const isSuccess = run.success && !hasErrors;

  if (isSuccess) {
    return (
      <div className="mt-3 flex items-start gap-2 p-2.5 rounded-lg bg-positive/10 border border-positive/20">
        <FontAwesomeIcon icon={faCheckCircle} className="text-positive-text mt-0.5 shrink-0 w-3 h-3" />
        <div className="flex-1 min-w-0">
          <p className="text-xs text-positive-light font-medium">Last run succeeded</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {formatTime(run.timestamp)}
            {run.scored != null && ` · ${run.scored} stocks ranked`}
            {run.durationMs != null && ` · ${(run.durationMs / 1000).toFixed(0)}s`}
          </p>
        </div>
      </div>
    );
  }

  const errorMsg = run.details || run.errors?.[0] || 'Unknown error';
  return (
    <div className="mt-3 flex items-start gap-2 p-2.5 rounded-lg bg-destructive/10 border border-destructive/20">
      <FontAwesomeIcon
        icon={hasErrors && run.success ? faExclamationTriangle : faTimesCircle}
        className="text-loss mt-0.5 shrink-0 w-3 h-3"
      />
      <div className="flex-1 min-w-0">
        <p className="text-xs text-destructive-light font-medium">
          {run.success ? 'Last run had errors' : 'Last run failed'}
        </p>
        <p className="text-[11px] text-muted-foreground mt-0.5">{formatTime(run.timestamp)}</p>
        <p className="text-[11px] text-loss/80 mt-0.5 truncate" title={errorMsg}>{errorMsg}</p>
      </div>
    </div>
  );
}

export default function DataFreshnessCard({ freshness }: DataFreshnessProps) {
  const { latestPriceDate, priceCount, latestRankDate, rankCount, totalPriceDates, totalRankDates, lastCronRun } = freshness;

  return (
    <div className="glass-card panel-body h-full">
      <div className="flex items-center gap-2 mb-3">
        <FontAwesomeIcon icon={faDatabase} className="text-chart-7-text" />
        <h3 className="text-sm font-bold text-foreground">Data Freshness</h3>
      </div>

      <div className="flex flex-col">
        <FreshnessRow
          label="Latest Prices"
          value={formatDate(latestPriceDate)}
          sub={`${priceCount.toLocaleString()} stocks`}
        />
        <FreshnessRow
          label="Filtered Rankings"
          value={formatDate(latestRankDate.filtered)}
          sub={`${rankCount.filtered} stocks`}
        />
        <FreshnessRow
          label="All Rankings"
          value={formatDate(latestRankDate.all)}
          sub={`${rankCount.all} stocks`}
        />
        <FreshnessRow
          label="Price History"
          value={`${totalPriceDates} trading days`}
        />
        <FreshnessRow
          label="Rank History"
          value={`${totalRankDates} trading days`}
        />
      </div>

      {lastCronRun ? (
        <CronStatusBadge run={lastCronRun} />
      ) : (
        <div className="mt-3 p-2.5 rounded-lg bg-muted/40 border border-border-subtle">
          <p className="text-[11px] text-dim text-center">No cron run recorded yet</p>
        </div>
      )}
    </div>
  );
}
