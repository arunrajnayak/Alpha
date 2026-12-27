'use client';
import TableSkeleton from '@/components/ui/TableSkeleton';

import EmptyState from '@/components/ui/EmptyState';
import React, { useState, useMemo } from 'react';
import { 
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow, 
    Paper
} from '@mui/material';
import { formatCurrency } from '@/lib/format';
import { TableVirtuoso } from 'react-virtuoso';
import { styled } from '@mui/material/styles';
import { format } from 'date-fns';
import { useInfiniteQuery } from '@tanstack/react-query';
import { getDailySnapshots } from '@/app/actions/snapshots';
type DailyPage = Awaited<ReturnType<typeof getDailySnapshots>>;
type DailyPortfolioSnapshot = DailyPage['rows'][number];
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import SwapVertIcon from '@mui/icons-material/SwapVert';
import RocketLaunchIcon from '@mui/icons-material/RocketLaunch';
import HoldingsModal from './HoldingsModal';
import { getSnapshotHoldings, HistoricalHolding } from '@/app/actions';
import ReturnChip from './ReturnChip';

// Styled components to match the "glass" look
const StyledTableCell = styled(TableCell)(() => ({
    borderBottom: '1px solid var(--border-subtle)',
    color: 'var(--subtle)', // gray-300
    '&.MuiTableCell-head': {
        backgroundColor: 'var(--card)',
        color: 'var(--muted-foreground)', // gray-400
        fontWeight: 600,
        textTransform: 'uppercase',
        fontSize: '0.75rem',
        cursor: 'pointer',
        userSelect: 'none',
        '&:hover': {
            color: 'var(--highlight)',
        },
    },
}));

const StyledTableRow = styled(TableRow)(() => ({
    '&:hover': {
        backgroundColor: 'color-mix(in srgb, var(--highlight) 2%, transparent)',
    },
}));

// Formatter helper
// const formatCurrency = (val: number) => {
//     return new Intl.NumberFormat('en-IN', {
//         style: 'currency',
//         currency: 'INR',
//         maximumFractionDigits: 0
//     }).format(val);
// };

type SortKey = 'date' | 'portfolioNAV' | 'dailyReturn' | 'dailyPnL' | 'drawdown' | 'cashflow';
type SortDirection = 'asc' | 'desc';

function SortIndicator({ 
  columnKey, 
  sortKey, 
  sortDirection 
}: { 
  columnKey: SortKey; 
  sortKey: SortKey; 
  sortDirection: SortDirection; 
}) {
  if (sortKey !== columnKey) {
    return <SwapVertIcon sx={{ fontSize: 14, ml: 0.5, opacity: 0.3, verticalAlign: 'middle' }} />;
  }
  return sortDirection === 'asc' 
    ? <ArrowUpwardIcon sx={{ fontSize: 14, ml: 0.5, verticalAlign: 'middle' }} /> 
    : <ArrowDownwardIcon sx={{ fontSize: 14, ml: 0.5, verticalAlign: 'middle' }} />;
}

// Virtuoso Components customized for this table
const VirtuosoScroller = React.forwardRef<HTMLDivElement, React.ComponentProps<typeof TableContainer>>((props, ref) => (
    <TableContainer component={Paper} {...props} ref={ref} sx={{ boxShadow: 'none', backgroundColor: 'transparent' }} />
));
VirtuosoScroller.displayName = 'VirtuosoScroller';

const VirtuosoTable = (props: React.ComponentProps<typeof Table>) => (
    <Table {...props} sx={{ borderCollapse: 'separate', tableLayout: 'fixed' }} />
);

const VirtuosoTableHead = React.forwardRef<HTMLTableSectionElement, React.ComponentProps<typeof TableHead>>((props, ref) => (
    <TableHead {...props} ref={ref} sx={{ position: 'sticky', top: 0, zIndex: 100, backgroundColor: 'var(--card)' }} />
));
VirtuosoTableHead.displayName = 'VirtuosoTableHead';

const VirtuosoTableBody = React.forwardRef<HTMLTableSectionElement, React.ComponentProps<typeof TableBody>>((props, ref) => (
    <TableBody {...props} ref={ref} />
));
VirtuosoTableBody.displayName = 'VirtuosoTableBody';

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const VirtuosoTableRow = ({ item, ...props }: { item: DailyPortfolioSnapshot } & React.ComponentProps<typeof TableRow>) => <StyledTableRow {...props} />;

export default function DailySnapshotTable({ initial, allDays = false, privacyMode }: {
    initial?: DailyPage; allDays?: boolean; privacyMode: boolean;
}) {
    const [sortKey, setSortKey] = useState<SortKey>('date');
    const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
    
    // Modal State
    const [modalOpen, setModalOpen] = useState(false);
    const [selectedDate, setSelectedDate] = useState<Date | null>(null);
    const [holdings, setHoldings] = useState<HistoricalHolding[]>([]);
    const [loadingHoldings, setLoadingHoldings] = useState(false);
    
    const handleViewHoldings = async (date: Date) => {
        setSelectedDate(date);
        setModalOpen(true);
        setLoadingHoldings(true);
        try {
            const data = await getSnapshotHoldings(date.toISOString());
            setHoldings(data);
        } catch (error) {
            console.error("Failed to fetch holdings:", error);
        } finally {
            setLoadingHoldings(false);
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
        initialData: initial && sortKey === 'date' && sortDirection === 'desc'
            ? { pages: [initial], pageParams: [0] } : undefined,
        queryFn: ({ pageParam }) => getDailySnapshots(pageParam, sortKey, sortDirection, allDays),
        getNextPageParam: page => page.next,
        staleTime: 60_000,
        gcTime: 300_000,
    });
    const sortedSnapshots = useMemo(() => query.data?.pages.flatMap(page => page.rows) ?? [], [query.data]);
    if (query.isPending) return <div role="status" aria-label="Loading snapshots"><TableSkeleton className="h-[var(--table-height)] motion-safe:animate-pulse" rows={16} /></div>;
    if (query.isError && !query.data) return <button onClick={() => query.refetch()}>Snapshots unavailable. Retry</button>;
    if (!sortedSnapshots.length) {
        return (
            <EmptyState title={allDays ? "No daily snapshots found" : "No trading activity found"} detail={allDays ? undefined : "Days with zero return are hidden."} />
        );
    }

    return (
        <>
        {query.isError && <button onClick={() => query.isFetchNextPageError ? query.fetchNextPage() : query.refetch()}>Could not refresh snapshots. Retry</button>}
        <Paper className="snapshot-table glass-card animate-fade-in-up" sx={{ height: 'var(--table-height)', backgroundColor: 'transparent', backgroundImage: 'none', boxShadow: 'none', overflow: 'hidden' }}>
            <TableVirtuoso
                key={sortKey + sortDirection}
                data={sortedSnapshots}
                endReached={() => { if (query.hasNextPage && !query.isFetching) void query.fetchNextPage(); }}
                components={{
                    Scroller: VirtuosoScroller,
                    Table: VirtuosoTable,
                    TableHead: VirtuosoTableHead,
                    TableBody: VirtuosoTableBody,
                    TableRow: VirtuosoTableRow,
                }}
                fixedHeaderContent={() => (
                    <TableRow sx={{ backgroundColor: 'var(--card)' }}>
                        <StyledTableCell onClick={() => handleSort('date')} sx={{ width: { xs: 110, sm: 150 }, position: 'sticky', top: 0, zIndex: 100, backgroundColor: 'var(--card)', borderRight: '1px solid var(--border-subtle)', cursor: 'pointer' }}>
                            Date <SortIndicator columnKey="date" sortKey={sortKey} sortDirection={sortDirection} />
                        </StyledTableCell>
                        {!privacyMode && (
                            <StyledTableCell align="right" sx={{ width: '120px', position: 'sticky', top: 0, zIndex: 100, backgroundColor: 'var(--card)' }}>Closing Value</StyledTableCell>
                        )}
                        {!privacyMode && (
                            <StyledTableCell align="right" sx={{ width: '120px', position: 'sticky', top: 0, zIndex: 100, backgroundColor: 'var(--card)' }}>Invested</StyledTableCell>
                        )}
                        {!privacyMode && (
                            <StyledTableCell align="right" onClick={() => handleSort('cashflow')} sx={{ width: '110px', position: 'sticky', top: 0, zIndex: 100, backgroundColor: 'var(--card)', cursor: 'pointer' }}>
                                Cashflow <SortIndicator columnKey="cashflow" sortKey={sortKey} sortDirection={sortDirection} />
                            </StyledTableCell>
                        )}
                        <StyledTableCell align="right" onClick={() => handleSort('portfolioNAV')} sx={{ width: '100px', position: 'sticky', top: 0, zIndex: 100, backgroundColor: 'var(--card)', cursor: 'pointer' }}>
                            NAV <SortIndicator columnKey="portfolioNAV" sortKey={sortKey} sortDirection={sortDirection} />
                        </StyledTableCell>
                        <StyledTableCell align="right" onClick={() => handleSort('dailyReturn')} sx={{ width: '120px', position: 'sticky', top: 0, zIndex: 100, backgroundColor: 'var(--card)', cursor: 'pointer' }}>
                            Return <SortIndicator columnKey="dailyReturn" sortKey={sortKey} sortDirection={sortDirection} />
                        </StyledTableCell>
                        {!privacyMode && (
                            <StyledTableCell align="right" onClick={() => handleSort('dailyPnL')} sx={{ width: '120px', position: 'sticky', top: 0, zIndex: 100, backgroundColor: 'var(--card)', cursor: 'pointer' }}>
                                P/L <SortIndicator columnKey="dailyPnL" sortKey={sortKey} sortDirection={sortDirection} />
                            </StyledTableCell>
                        )}
                        <StyledTableCell align="right" onClick={() => handleSort('drawdown')} sx={{ width: '100px', position: 'sticky', top: 0, zIndex: 100, backgroundColor: 'var(--card)', cursor: 'pointer' }}>
                            Drawdown <SortIndicator columnKey="drawdown" sortKey={sortKey} sortDirection={sortDirection} />
                        </StyledTableCell>
                    </TableRow>
                )}
                itemContent={(_, row) => {
                    const isProfit = (row.dailyPnL || 0) >= 0;

                    return (
                        <>
                            <StyledTableCell component="th" scope="row" sx={{ backgroundColor: 'var(--card)', borderRight: '1px solid var(--border-subtle)' }}>
                                <span className="font-semibold text-foreground">
                                    {format(new Date(row.date), 'dd MMM yyyy')}
                                </span>
                            </StyledTableCell>
                            {!privacyMode && (
                                <StyledTableCell align="right">
                                    <span
                                        className="text-foreground font-medium cursor-pointer hover:text-primary-text hover:underline transition-colors"
                                        onClick={() => handleViewHoldings(new Date(row.date))}
                                        title="View Holdings"
                                    >
                                        {formatCurrency(row.totalEquity)}
                                    </span>
                                </StyledTableCell>
                            )}
                            {!privacyMode && (
                                <StyledTableCell align="right">
                                    <span className="text-muted-foreground">{formatCurrency(row.investedCapital)}</span>
                                </StyledTableCell>
                            )}
                            {!privacyMode && (
                                <StyledTableCell align="right">
                                    {(() => {
                                        const cf = row.cashflow;
                                        if (cf == null) return <span>—</span>;
                                        if (cf === 0) return <span>{formatCurrency(0)}</span>;
                                        const isPositive = cf > 0;
                                        return (
                                            <span className={`text-xs font-medium ${isPositive ? 'text-gain' : 'text-loss'}`}>
                                                {isPositive ? '+' : ''}{formatCurrency(cf)}
                                            </span>
                                        );
                                    })()}
                                </StyledTableCell>
                            )}
                            <StyledTableCell align="right">
                                <span className="text-primary-light font-mono">{row.portfolioNAV != null ? row.portfolioNAV.toFixed(2) : '-'}</span>
                            </StyledTableCell>
                            <StyledTableCell align="right">
                                <ReturnChip value={row.dailyReturn} period="daily" />
                            </StyledTableCell>
                            {!privacyMode && (
                                <StyledTableCell align="right">
                                    <span className={`text-sm ${isProfit ? 'text-gain' : 'text-loss'}`}>
                                        {row.dailyPnL != null ? ((isProfit ? '+' : '') + formatCurrency(row.dailyPnL, 0, 0)) : '-'}
                                    </span>
                                </StyledTableCell>
                            )}
                            <StyledTableCell align="right">
                                {(() => {
                                    if (row.drawdown == null) return <span>—</span>;
                                    const dd = row.drawdown;
                                    const isATH = dd >= -0.0001;

                                    let colorClass = 'text-muted-foreground';
                                    if (isATH) colorClass = 'text-caution font-bold flex items-center justify-end gap-1';
                                    else if (dd < -0.20) colorClass = 'text-destructive font-medium';
                                    else if (dd < -0.10) colorClass = 'text-caution-text';
                                    else if (dd < -0.05) colorClass = 'text-warning-text';

                                    if (isATH && !allDays) {
                                        return (
                                            <span className={colorClass}>
                                                ATH <RocketLaunchIcon sx={{ fontSize: 16 }} />
                                            </span>
                                        );
                                    }

                                    return (
                                        <span className={colorClass}>
                                            {(dd * 100).toFixed(2)}%
                                        </span>
                                    );
                                })()}
                            </StyledTableCell>
                        </>
                    );
                }}
            />
        </Paper>
        <HoldingsModal 
            open={modalOpen && !privacyMode}
            onClose={() => setModalOpen(false)} 
            date={selectedDate} 
            holdings={holdings} 
            isLoading={loadingHoldings} 
        />
        </>
    );
}
