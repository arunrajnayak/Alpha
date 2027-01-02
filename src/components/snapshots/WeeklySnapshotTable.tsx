'use client';
import { PendingTable } from '@/components/ui/PendingTable';

import { snapshotComponents, snapshotTableClass } from './SnapshotGrid';
import { TableVirtuoso } from 'react-virtuoso';
import EmptyState from '@/components/ui/EmptyState';
import { RevealCard } from '@/components/ui/MotionPrimitives';

import { formatCurrency } from '@/lib/format';

import { formatMarketDate } from '@/lib/tz';
import { WeeklyPortfolioSnapshot } from '@prisma/client';
import ReturnChip from './ReturnChip';

const formatMcap = (
  large: number | null,
  mid: number | null,
  small: number | null,
  micro: number | null,
  nano?: number | null
) => {
  const l = large ? Math.round(large) : 0;
  const m = mid ? Math.round(mid) : 0;
  const s = small ? Math.round(small) : 0;
  const mi = micro ? Math.round(micro) : 0;
  const na = nano ? Math.round(nano) : 0;

  return (
    <div className="inline-flex" title={`Large ${l}% · Mid ${m}% · Small ${s}% · Micro ${mi}% · Nano ${na}%`}>
      <div className="flex h-3 w-32 rounded-full overflow-hidden bg-popover mx-auto border border-line">
        {l > 0 && <div style={{ width: `${l}%` }} className="h-full bg-info" />}
        {m > 0 && <div style={{ width: `${m}%` }} className="h-full bg-brand-highlight" />}
        {s > 0 && <div style={{ width: `${s}%` }} className="h-full bg-chart-9" />}
        {mi > 0 && <div style={{ width: `${mi}%` }} className="h-full bg-chart-10" />}
        {na > 0 && <div style={{ width: `${na}%` }} className="h-full bg-nano" />}
      </div>
    </div>
  );
};

const formatWinLossAvg = (avgWin: number | null, avgLoss: number | null) => {
  const w = avgWin || 0;
  const l = avgLoss ? Math.abs(avgLoss) : 0;
  const total = w + l;

  if (total === 0) return <span className="text-dim">-</span>;

  const wPct = (w / total) * 100;
  const lPct = (l / total) * 100;

  return (
    <div className="flex items-center justify-center gap-2">
      <span className="text-xs font-medium text-gain min-w-[32px] text-right">{w.toFixed(1)}</span>
      <div className="flex h-3 w-24 rounded-full overflow-hidden bg-popover border border-line">
        <div style={{ width: `${wPct}%` }} className="h-full bg-success" />
        <div style={{ width: `${lPct}%` }} className="h-full bg-negative" />
      </div>
      <span className="text-xs font-medium text-negative-text min-w-[32px] text-left">{l.toFixed(1)}</span>
    </div>
  );
};

export default function WeeklySnapshotTable({
  snapshots,
  privacyMode = false,
}: {
  snapshots: WeeklyPortfolioSnapshot[];
  privacyMode?: boolean;
}) {
  if (!snapshots || snapshots.length === 0) {
    return <EmptyState title="No weekly snapshots found." />;
  }

  return (
    <RevealCard immediate className="snapshot-table glass-card h-[var(--table-height)] overflow-hidden">
      <TableVirtuoso
        data={snapshots}
        components={snapshotComponents}
        fixedHeaderContent={() => renderHeader(privacyMode)}
        itemContent={(_, row) => (
          <>
            <th scope="row">
              <span className="font-semibold text-foreground">
                {formatMarketDate(new Date(row.date), 'dd MMM yyyy')}
              </span>
            </th>
            {!privacyMode && (
              <td align="right">
                <span className="text-foreground font-medium">{formatCurrency(row.totalEquity)}</span>
              </td>
            )}
            <td align="right">
              <span className="text-primary-light font-mono">{row.nav != null ? row.nav.toFixed(2) : '-'}</span>
            </td>
            <td align="right">
              <ReturnChip value={row.weeklyReturn} period="weekly" />
            </td>
            <td align="right">
              <span className="text-subtle">{row.winPercent != null ? `${row.winPercent.toFixed(1)}%` : '-'}</span>
            </td>
            <td align="center">{formatWinLossAvg(row.avgWinnerGain, row.avgLoserLoss)}</td>
            <td align="right">
              <span className="text-muted-foreground">
                {row.avgHoldingPeriod != null ? row.avgHoldingPeriod.toFixed(1) : '-'}
              </span>
            </td>
            <td align="center">
              {formatMcap(
                row.largeCapPercent,
                row.midCapPercent,
                row.smallCapPercent,
                row.microCapPercent,
                row.nanoCapPercent
              )}
            </td>
          </>
        )}
      />
    </RevealCard>
  );
}

function renderHeader(privacyMode: boolean) {
  return (
    <tr>
      <th className="min-w-24 sm:min-w-32">Date</th>
      {!privacyMode && <th align="right">Closing Value</th>}
      <th align="right" className="min-w-16">NAV</th>
      <th align="right" className="min-w-28">Return</th>
      <th align="right">Win %</th>
      <th align="center" className="min-w-48 sm:min-w-52">
        <span>Win/Loss Avg</span>
      </th>
      <th align="right">
        <span title="Avg Holding Period (Days)" className="inline-flex">
          <span>Hold Days</span>
        </span>
      </th>
      <th align="center" className="min-w-36 sm:min-w-40">
        <span title="Large/Mid/Small/Micro/Nano %" className="inline-flex">
          <span>Mcap Split</span>
        </span>
      </th>
    </tr>
  );
}
export function WeeklySnapshotPending({ privacyMode = true }: { privacyMode?: boolean }) {
  return <PendingTable tableClassName={snapshotTableClass} header={renderHeader(privacyMode)} />;
}
