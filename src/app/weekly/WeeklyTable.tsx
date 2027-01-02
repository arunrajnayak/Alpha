'use client';
import { snapshotTableClass } from '@/components/snapshots/SnapshotGrid';
import { PendingTable } from '@/components/ui/PendingTable';
import { RevealCard } from '@/components/ui/MotionPrimitives';

import { useLiveData } from '@/context/LiveDataContext';
import type { WeeklyPortfolioSnapshot } from '@prisma/client';
import { formatMarketDate } from '@/lib/tz';
import { formatReturn } from '@/lib/financial-formats';
import { formatCurrency } from '@/lib/format';

export default function WeeklyTable({ snapshots }: { snapshots: WeeklyPortfolioSnapshot[] }) {
  const { privacyMode } = useLiveData();
  return (
    <div className="page-stack">
      <h1 className="page-title gradient-text">Weekly Snapshots</h1>
      <RevealCard
        immediate
        className="scroll-smooth max-md:whitespace-nowrap max-md:[&_:is(th,td)]:p-1.5! max-md:[&_table]:text-xs! max-md:[&_tr>:first-child]:sticky max-md:[&_tr>:first-child]:left-0 max-md:[&_tr>:first-child]:bg-card"
        style={{
          overflowX: 'auto',
          background: 'var(--card)',
          borderRadius: 'var(--radius)',
          border: '1px solid var(--border)',
        }}
      >
        <table className="snapshot-rows" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
          <thead>{renderHeader()}</thead>
          <tbody>
            {snapshots.map((s) => (
              <tr key={s.id} style={{ borderBottom: '1px solid var(--border)' }}>
                <td style={{ padding: '1rem' }}>{formatMarketDate(s.date, 'dd/MM/yyyy')}</td>
                <td style={{ padding: '1rem', textAlign: 'right' }}>
                  {privacyMode ? '••••' : formatCurrency(s.totalEquity)}
                </td>
                <td style={{ padding: '1rem', textAlign: 'right' }}>{s.nav.toFixed(2)}</td>
                <td
                  style={{
                    padding: '1rem',
                    textAlign: 'right',
                    color: (s.weeklyReturn || 0) >= 0 ? 'var(--gain)' : 'var(--loss)',
                  }}
                >
                  {formatReturn(s.weeklyReturn)}
                </td>
                <td style={{ padding: '1rem', textAlign: 'right', color: 'var(--gain)' }}>
                  {s.winPercent == null ? '-' : s.winPercent.toFixed(1) + '%'}
                </td>
                <td style={{ padding: '1rem', textAlign: 'right', color: 'var(--loss)' }}>
                  {s.lossPercent == null ? '-' : s.lossPercent.toFixed(1) + '%'}
                </td>
                <td style={{ padding: '1rem', textAlign: 'right' }}>{s.avgHoldingPeriod?.toFixed(0) ?? '-'}</td>
                <td style={{ padding: '1rem', textAlign: 'right' }}>
                  {s.largeCapPercent == null ? '-' : s.largeCapPercent.toFixed(1) + '%'}
                </td>
                <td style={{ padding: '1rem', textAlign: 'right' }}>
                  {s.midCapPercent == null ? '-' : s.midCapPercent.toFixed(1) + '%'}
                </td>
                <td style={{ padding: '1rem', textAlign: 'right' }}>
                  {s.smallCapPercent == null ? '-' : s.smallCapPercent.toFixed(1) + '%'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </RevealCard>
    </div>
  );
}

function renderHeader() {
  return (
    <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)', background: 'var(--raised)' }}>
      <th style={{ padding: '1rem' }}>Date</th>
      <th style={{ padding: '1rem', textAlign: 'right' }}>Total Equity</th>
      <th style={{ padding: '1rem', textAlign: 'right' }}>NAV</th>
      <th style={{ padding: '1rem', textAlign: 'right' }}>Weekly Return</th>
      <th style={{ padding: '1rem', textAlign: 'right' }}>Win %</th>
      <th style={{ padding: '1rem', textAlign: 'right' }}>Loss %</th>
      <th style={{ padding: '1rem', textAlign: 'right' }}>Avg Hold (Days)</th>
      <th style={{ padding: '1rem', textAlign: 'right' }}>Large Cap %</th>
      <th style={{ padding: '1rem', textAlign: 'right' }}>Mid Cap %</th>
      <th style={{ padding: '1rem', textAlign: 'right' }}>Small Cap %</th>
    </tr>
  );
}
export function WeeklyPending() {
  return <PendingTable tableClassName={snapshotTableClass} header={renderHeader()} />;
}
