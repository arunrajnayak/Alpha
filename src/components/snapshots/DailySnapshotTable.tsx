'use client';
import { useLiveData } from '@/context/LiveDataContext';
import { PendingTable } from '@/components/ui/PendingTable';
import { ArrowUpDown, ArrowUp, ArrowDown, Rocket } from 'lucide-react';

import EmptyState from '@/components/ui/EmptyState';
import { RevealCard } from '@/components/ui/MotionPrimitives';
import React, { useState, useMemo } from 'react';

import { formatReturn } from '@/lib/financial-formats';
import { formatCurrency } from '@/lib/format';
import { snapshotComponents, snapshotTableClass } from './SnapshotGrid';
import { TableVirtuoso } from 'react-virtuoso';

import { formatMarketDate } from '@/lib/tz';
import { useInfiniteQuery } from '@tanstack/react-query';
import { getDailySnapshots } from '@/app/actions/snapshots';
type DailyPage = Awaited<ReturnType<typeof getDailySnapshots>>;

import HoldingsModal from './HoldingsModal';
import { getSnapshotHoldings, HistoricalHolding } from '@/app/actions';
import ReturnChip from './ReturnChip';

type SortKey = 'date' | 'portfolioNAV' | 'dailyReturn' | 'dailyPnL' | 'drawdown' | 'cashflow';
type SortDirection = 'asc' | 'desc';

function SortIndicator({
  columnKey,
  sortKey,
  sortDirection,
}: {
  columnKey: SortKey;
  sortKey: SortKey;
  sortDirection: SortDirection;
}) {
  if (sortKey !== columnKey) {
    return <ArrowUpDown size={14} className="inline opacity-30 ml-1" />;
  }
  return sortDirection === 'asc' ? (
    <ArrowUp size={14} className="inline ml-1" />
  ) : (
    <ArrowDown size={14} className="inline ml-1" />
  );
}

// Virtuoso Components customized for this table
export default function DailySnapshotTable({
  initial,
  allDays = false,
  privacyMode,
}: {
  initial?: DailyPage;
  allDays?: boolean;
  privacyMode: boolean;
}) {
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [holdings, setHoldings] = useState<HistoricalHolding[]>([]);
  const [loadingHoldings, setLoadingHoldings] = useState(false);

  const latest = React.useRef(0);
  const [failure, setFailure] = useState(false);
  const handleViewHoldings = async (date: Date) => {
    const request = ++latest.current;
    setFailure(false);
    setHoldings([]);
    setSelectedDate(date);
    setModalOpen(true);
    setLoadingHoldings(true);
    try {
      const data = await getSnapshotHoldings(date.toISOString());
      if (request === latest.current) setHoldings(data);
    } catch {
      if (request === latest.current) setFailure(true);
    } finally {
      if (request === latest.current) setLoadingHoldings(false);
    }
  };

  const handleSort = (key: SortKey) => {
    const defaultKey = 'date';
    const defaultDirection = 'desc';
    const isDefault = sortKey === defaultKey && sortDirection === defaultDirection;

    if (sortKey === key && !isDefault) {
      if (sortDirection === 'asc') {
        setSortDirection('desc');
      } else {
        setSortKey(defaultKey);
        setSortDirection(defaultDirection);
      }
    } else {
      setSortKey(key);
      setSortDirection('asc');
    }
  };

  const query = useInfiniteQuery({
    queryKey: ['snapshots', 'days', allDays, sortKey, sortDirection],
    initialPageParam: 0,
    initialData:
      initial && sortKey === 'date' && sortDirection === 'desc' ? { pages: [initial], pageParams: [0] } : undefined,
    queryFn: ({ pageParam }) => getDailySnapshots(pageParam, sortKey, sortDirection, allDays),
    getNextPageParam: (page) => page.next,
    staleTime: 60_000,
    gcTime: 300_000,
  });
  const sortedSnapshots = useMemo(() => query.data?.pages.flatMap((page) => page.rows) ?? [], [query.data]);
  if (query.isPending)
    return (
      <div role="status" aria-label="Loading snapshots">
        <PendingTable tableClassName={`${snapshotTableClass} ${privacyMode ? '' : 'daily-holdings'}`} header={renderHeader(privacyMode, sortKey, sortDirection, handleSort)} />
      </div>
    );
  if (query.isError && !query.data)
    return <button onClick={() => query.refetch()}>Snapshots unavailable. Retry</button>;
  if (!sortedSnapshots.length) {
    return (
      <EmptyState
        title={allDays ? 'No daily snapshots found' : 'No trading activity found'}
        detail={allDays ? undefined : 'Days with zero return are hidden.'}
      />
    );
  }

  return (
    <>
      {query.isError && (
        <button onClick={() => (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}>
          Could not refresh snapshots. Retry
        </button>
      )}
      <RevealCard immediate className={`snapshot-table glass-card h-[var(--table-height)] overflow-hidden ${privacyMode ? '' : 'daily-holdings'}`}>
        <TableVirtuoso
          key={sortKey + sortDirection}
          data={sortedSnapshots}
          endReached={() => {
            if (query.hasNextPage && !query.isFetching) void query.fetchNextPage();
          }}
          components={snapshotComponents}
          fixedHeaderContent={() => renderHeader(privacyMode, sortKey, sortDirection, handleSort)}
          itemContent={(_, row) => {
            const isProfit = (row.dailyPnL || 0) >= 0;

            return (
              <>
                <th scope="row">
                  <span className="font-semibold text-foreground">
                    {formatMarketDate(new Date(row.date), 'dd MMM yyyy')}
                  </span>
                </th>
                {!privacyMode && (
                  <td align="right">
                    <button
                      type="button"
                      className="text-foreground font-medium cursor-pointer hover:text-primary-text hover:underline transition-colors max-md:min-h-11 md:min-h-0! md:min-w-0!"
                      onClick={() => handleViewHoldings(new Date(row.date))}
                      title="View Holdings"
                    >
                      {formatCurrency(row.totalEquity)}
                    </button>
                  </td>
                )}
                {!privacyMode && (
                  <td align="right">
                    <span className="text-muted-foreground">{formatCurrency(row.investedCapital)}</span>
                  </td>
                )}
                {!privacyMode && (
                  <td align="right">
                    {(() => {
                      const cf = row.cashflow;
                      if (cf == null) return <span>—</span>;
                      if (cf === 0) return <span>{formatCurrency(0)}</span>;
                      const isPositive = cf > 0;
                      return (
                        <span className={`text-xs font-medium ${isPositive ? 'text-gain' : 'text-loss'}`}>
                          {isPositive ? '+' : ''}
                          {formatCurrency(cf)}
                        </span>
                      );
                    })()}
                  </td>
                )}
                <td align="right">
                  <span className="text-primary-light font-mono">
                    {row.portfolioNAV != null ? row.portfolioNAV.toFixed(2) : '-'}
                  </span>
                </td>
                <td align="right">
                  <ReturnChip value={row.dailyReturn} period="daily" />
                </td>
                {!privacyMode && (
                  <td align="right">
                    <span className={`text-sm ${isProfit ? 'text-gain' : 'text-loss'}`}>
                      {row.dailyPnL != null ? (isProfit ? '+' : '') + formatCurrency(row.dailyPnL, 0, 0) : '-'}
                    </span>
                  </td>
                )}
                <td align="right">
                  {(() => {
                    if (row.drawdown == null) return <span>—</span>;
                    const dd = row.drawdown;
                    const isATH = dd >= -0.0001;

                    let colorClass = 'text-muted-foreground';
                    if (isATH) colorClass = 'text-caution font-bold flex items-center justify-end gap-1';
                    else if (dd < -0.2) colorClass = 'text-destructive font-medium';
                    else if (dd < -0.1) colorClass = 'text-caution-text';
                    else if (dd < -0.05) colorClass = 'text-warning-text';

                    if (isATH && !allDays) {
                      return (
                        <span className={colorClass}>
                          ATH <Rocket size={16} />
                        </span>
                      );
                    }

                    return <span className={colorClass}>{formatReturn(dd)}</span>;
                  })()}
                </td>
              </>
            );
          }}
        />
      </RevealCard>
      <HoldingsModal
        open={modalOpen && !privacyMode}
        onClose={() => setModalOpen(false)}
        retry={failure && selectedDate ? () => handleViewHoldings(selectedDate) : undefined}
        date={selectedDate}
        holdings={holdings}
        isLoading={loadingHoldings}
      />
    </>
  );
}

function renderHeader(
  privacyMode: boolean,
  sortKey: SortKey = 'date',
  sortDirection: SortDirection = 'desc',
  handleSort: (key: SortKey) => void = () => {}
) {
  return (
    <tr>
      <th className="cursor-pointer min-w-24 sm:min-w-32" onClick={() => handleSort('date')}>
        Date <SortIndicator columnKey="date" sortKey={sortKey} sortDirection={sortDirection} />
      </th>
      {!privacyMode && (
        <th align="right" style={{ minWidth: 120 }}>
          Closing Value
        </th>
      )}
      {!privacyMode && (
        <th align="right" style={{ minWidth: 120 }}>
          Invested
        </th>
      )}
      {!privacyMode && (
        <th align="right" onClick={() => handleSort('cashflow')} className="cursor-pointer" style={{ minWidth: 110 }}>
          Cashflow <SortIndicator columnKey="cashflow" sortKey={sortKey} sortDirection={sortDirection} />
        </th>
      )}
      <th align="right" onClick={() => handleSort('portfolioNAV')} className="cursor-pointer" style={{ minWidth: 100 }}>
        NAV <SortIndicator columnKey="portfolioNAV" sortKey={sortKey} sortDirection={sortDirection} />
      </th>
      <th align="right" onClick={() => handleSort('dailyReturn')} className="cursor-pointer" style={{ minWidth: 120 }}>
        Return <SortIndicator columnKey="dailyReturn" sortKey={sortKey} sortDirection={sortDirection} />
      </th>
      {!privacyMode && (
        <th align="right" onClick={() => handleSort('dailyPnL')} className="cursor-pointer" style={{ minWidth: 120 }}>
          P/L <SortIndicator columnKey="dailyPnL" sortKey={sortKey} sortDirection={sortDirection} />
        </th>
      )}
      <th align="right" onClick={() => handleSort('drawdown')} className="cursor-pointer" style={{ minWidth: 100 }}>
        Drawdown <SortIndicator columnKey="drawdown" sortKey={sortKey} sortDirection={sortDirection} />
      </th>
    </tr>
  );
}
export function DailyPending() {
  const { privacyMode } = useLiveData();
  return <PendingTable tableClassName={`${snapshotTableClass} ${privacyMode ? '' : 'daily-holdings'}`} header={renderHeader(privacyMode)} />;
}
