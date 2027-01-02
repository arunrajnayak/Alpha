'use client';
import { PendingTable } from '@/components/ui/PendingTable';

import { snapshotComponents, snapshotTableClass } from './SnapshotGrid';
import { TableVirtuoso } from 'react-virtuoso';
import EmptyState from '@/components/ui/EmptyState';
import { RevealCard } from '@/components/ui/MotionPrimitives';

import { formatCurrency } from '@/lib/format';

import { formatMarketDate } from '@/lib/tz';
import { MonthlyPortfolioSnapshot } from '@prisma/client';
import ReturnChip from './ReturnChip';

export default function MonthlySnapshotTable({
  snapshots,
  privacyMode = false,
}: {
  snapshots: MonthlyPortfolioSnapshot[];
  privacyMode?: boolean;
}) {
  if (!snapshots || snapshots.length === 0) {
    return <EmptyState title="No monthly snapshots found." />;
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
              <span className="font-semibold text-foreground">{formatMarketDate(new Date(row.date), 'MMM yyyy')}</span>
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
              <ReturnChip value={row.monthlyReturn} period="monthly" />
            </td>
            <td align="center">
              <span className="text-subtle">{row.exitCount != null ? row.exitCount : '-'}</span>
            </td>
            <td align="center">
              <span className="text-subtle">
                {row.avgExitsPerMonth != null ? row.avgExitsPerMonth.toFixed(1) : '-'}
              </span>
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
      <th align="center">Trades</th>
      <th align="center">Avg Trades</th>
    </tr>
  );
}
export function MonthlySnapshotPending({ privacyMode = true }: { privacyMode?: boolean }) {
  return <PendingTable tableClassName={snapshotTableClass} header={renderHeader(privacyMode)} />;
}
