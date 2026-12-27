'use client';

import { TableVirtuoso } from 'react-virtuoso';
import EmptyState from '@/components/ui/EmptyState';
import { 
    Table, TableBody, TableCell, TableHead, TableRow,
    Paper
} from '@mui/material';
import { formatCurrency } from '@/lib/format';
import { styled } from '@mui/material/styles';
import { format } from 'date-fns';
import { MonthlyPortfolioSnapshot } from '@prisma/client';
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

const components = {
    Table: (props: React.ComponentProps<'table'>) => <Table {...props} aria-label='monthly snapshot table'
        sx={{ minWidth: { xs: 580, sm: 1000 }, borderCollapse: 'separate', '& tbody tr:hover': { bgcolor: 'color-mix(in srgb, var(--highlight) 2%, transparent)' } }} />,
    TableHead, TableBody,
};

export default function MonthlySnapshotTable({ snapshots, privacyMode = false }: { snapshots: MonthlyPortfolioSnapshot[]; privacyMode?: boolean }) {
    if (!snapshots || snapshots.length === 0) {
        return (
            <EmptyState title="No monthly snapshots found." />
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
                        <StyledTableCell align="center">Trades</StyledTableCell>
                        <StyledTableCell align="center">Avg Trades</StyledTableCell>

                    </TableRow>
            )} itemContent={(_, row) => (
                            <>
                                <StyledTableCell component="th" scope="row">
                                    <span className="font-semibold text-foreground">
                                        {format(new Date(row.date), 'MMM yyyy')}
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
                                    <ReturnChip value={row.monthlyReturn} period="monthly" />
                                </StyledTableCell>
                                <StyledTableCell align="center">
                                    <span className="text-subtle">
                                        {row.exitCount != null ? row.exitCount : '-'}
                                    </span>
                                </StyledTableCell>
                                <StyledTableCell align="center">
                                    <span className="text-subtle">
                                        {row.avgExitsPerMonth != null ? row.avgExitsPerMonth.toFixed(1) : '-'}
                                    </span>
                                </StyledTableCell>


                            </>
            )} />
        </Paper>
    );
}
