'use client';

import { TableVirtuoso } from 'react-virtuoso';
import EmptyState from '@/components/ui/EmptyState';
import { 
    Table, TableBody, TableCell, TableHead, TableRow,
    Paper, Tooltip
} from '@mui/material';
import { formatCurrency } from '@/lib/format';
import { styled } from '@mui/material/styles';
import { format } from 'date-fns';
import { WeeklyPortfolioSnapshot } from '@prisma/client';
import ReturnChip from './ReturnChip';

const StyledTableCell = styled(TableCell)(() => ({
    borderBottom: '1px solid var(--border-subtle)',
    color: 'var(--subtle)',
    whiteSpace: 'nowrap',
    '&.MuiTableCell-head': {
        backgroundColor: 'var(--card)',
        color: 'var(--muted-foreground)',
        fontWeight: 600,
        textTransform: 'uppercase',
        fontSize: '0.75rem',
    },
}));

const formatMcap = (large: number | null, mid: number | null, small: number | null, micro: number | null, nano?: number | null) => {
    const l = large ? Math.round(large) : 0;
    const m = mid ? Math.round(mid) : 0;
    const s = small ? Math.round(small) : 0;
    const mi = micro ? Math.round(micro) : 0;
    const na = nano ? Math.round(nano) : 0;
    
    return (
        <Tooltip title={
            <div className="text-xs">
                <div>Large: <span className="text-info-text">{l}%</span></div>
                <div>Mid: <span className="text-brand-highlight-text">{m}%</span></div>
                <div>Small: <span className="text-chart-9-text">{s}%</span></div>
                <div>Micro: <span className="text-chart-10-text">{mi}%</span></div>
                <div>Nano: <span className="text-nano">{na}%</span></div>
            </div>
        }>
            <div className="flex h-3 w-32 rounded-full overflow-hidden bg-popover mx-auto border border-line">
                {l > 0 && <div style={{ width: `${l}%` }} className="h-full bg-info" />}
                {m > 0 && <div style={{ width: `${m}%` }} className="h-full bg-brand-highlight" />}
                {s > 0 && <div style={{ width: `${s}%` }} className="h-full bg-chart-9" />}
                {mi > 0 && <div style={{ width: `${mi}%` }} className="h-full bg-chart-10" />}
                {na > 0 && <div style={{ width: `${na}%` }} className="h-full bg-nano" />}
            </div>
        </Tooltip>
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

const components = {
    Table: (props: React.ComponentProps<'table'>) => <Table {...props} aria-label='weekly snapshot table'
        sx={{ minWidth: 1000, borderCollapse: 'separate', '& tbody tr:hover': { bgcolor: 'color-mix(in srgb, var(--highlight) 2%, transparent)' } }} />,
    TableHead, TableBody,
};

export default function WeeklySnapshotTable({ snapshots, privacyMode = false }: { snapshots: WeeklyPortfolioSnapshot[]; privacyMode?: boolean }) {
    if (!snapshots || snapshots.length === 0) {
        return (
            <EmptyState title="No weekly snapshots found." />
        );
    }

    return (
        <Paper className="snapshot-table glass-card animate-fade-in-up" sx={{ height: 'var(--table-height)', background: 'transparent' }}>
            <TableVirtuoso data={snapshots} components={components} fixedHeaderContent={() => (
                    <TableRow>
                        <StyledTableCell>Date</StyledTableCell>
                        {!privacyMode && (
                            <StyledTableCell align="right">Closing Value</StyledTableCell>
                        )}
                        <StyledTableCell align="right">NAV</StyledTableCell>
                        <StyledTableCell align="right">Return</StyledTableCell>
                        <StyledTableCell align="right">Win %</StyledTableCell>
                        <StyledTableCell align="center">
                            <span>Win/Loss Avg</span>
                        </StyledTableCell>
                         <StyledTableCell align="right">
                             <Tooltip title="Avg Holding Period (Days)">
                                <span>Hold Days</span>
                             </Tooltip>
                         </StyledTableCell>
                        <StyledTableCell align="center">
                            <Tooltip title="Large/Mid/Small/Micro/Nano %">
                                <span>Mcap Split</span>
                            </Tooltip>
                        </StyledTableCell>
                    </TableRow>
            )} itemContent={(_, row) => (
                            <>
                                <StyledTableCell component="th" scope="row">
                                    <span className="font-semibold text-foreground">
                                        {format(new Date(row.date), 'dd MMM yyyy')}
                                    </span>
                                </StyledTableCell>
                                {!privacyMode && (
                                    <StyledTableCell align="right">
                                        <span className="text-foreground font-medium">{formatCurrency(row.totalEquity)}</span>
                                    </StyledTableCell>
                                )}
                                <StyledTableCell align="right">
                                    <span className="text-primary-light font-mono">{row.nav != null ? row.nav.toFixed(2) : '-'}</span>
                                </StyledTableCell>
                                <StyledTableCell align="right">
                                    <ReturnChip value={row.weeklyReturn} period="weekly" />
                                </StyledTableCell>
                                <StyledTableCell align="right">
                                    <span className="text-subtle">
                                        {row.winPercent != null ? `${row.winPercent.toFixed(1)}%` : '-'}
                                    </span>
                                </StyledTableCell>
                                <StyledTableCell align="center">
                                    {formatWinLossAvg(row.avgWinnerGain, row.avgLoserLoss)}
                                </StyledTableCell>
                                <StyledTableCell align="right">
                                    <span className="text-muted-foreground">
                                        {row.avgHoldingPeriod != null ? row.avgHoldingPeriod.toFixed(1) : '-'}
                                    </span>
                                </StyledTableCell>
                                <StyledTableCell align="center">
                                    {formatMcap(row.largeCapPercent, row.midCapPercent, row.smallCapPercent, row.microCapPercent, row.nanoCapPercent)}
                                </StyledTableCell>
                            </>
            )} />
        </Paper>
    );
}
