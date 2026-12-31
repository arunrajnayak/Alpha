'use client';

import { Bar } from '@/components/ui/PageSkeleton';
import { PendingTable } from '@/components/ui/PendingTable';
import { useLiveData } from '@/context/LiveDataContext';
import EmptyState from '@/components/ui/EmptyState';
import { useState, useMemo, memo } from 'react';
import { formatCurrency, formatNumber } from '@/lib/format';
import { HistoricalHoldingData } from '@/lib/types';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Paper from '@mui/material/Paper';
import Chip from '@mui/material/Chip';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import SwapVertIcon from '@mui/icons-material/SwapVert';
import { styled } from '@mui/material/styles';

type SortKey = 'symbol' | 'totalPnl' | 'realizedPnl' | 'unrealizedPnl' | 'currentValue' | 'quantity' | 'dividends';
type SortDirection = 'asc' | 'desc';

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

// Sort indicator component - memoized to prevent unnecessary re-renders
const SortIndicator = memo(function SortIndicator({ 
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
});


function renderHeader(privacyMode: boolean, sortKey: SortKey, sortDirection: SortDirection, handleSort: (key: SortKey) => void) {
  return (
    <TableRow>
        <StyledTableCell onClick={() => handleSort('symbol')} sx={{ position: 'sticky', left: 0, top: 0, zIndex: 20, bgcolor: 'var(--card)' }}>
          Symbol<SortIndicator columnKey="symbol" sortKey={sortKey} sortDirection={sortDirection} />
        </StyledTableCell>
        {!privacyMode && (
          <>
            <StyledTableCell align="right" onClick={() => handleSort('quantity')} sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)' }}>
              Hold Qty<SortIndicator columnKey="quantity" sortKey={sortKey} sortDirection={sortDirection} />
            </StyledTableCell>
            <StyledTableCell align="right" onClick={() => handleSort('currentValue')} sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)' }}>
              Current Value<SortIndicator columnKey="currentValue" sortKey={sortKey} sortDirection={sortDirection} />
            </StyledTableCell>
            <StyledTableCell align="right" onClick={() => handleSort('realizedPnl')} sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)' }}>
              Realized P/L<SortIndicator columnKey="realizedPnl" sortKey={sortKey} sortDirection={sortDirection} />
            </StyledTableCell>
            <StyledTableCell align="right" onClick={() => handleSort('unrealizedPnl')} sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)' }}>
              Unrealized P/L<SortIndicator columnKey="unrealizedPnl" sortKey={sortKey} sortDirection={sortDirection} />
            </StyledTableCell>
            <StyledTableCell align="right" onClick={() => handleSort('dividends')} sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)' }}>
              Dividends<SortIndicator columnKey="dividends" sortKey={sortKey} sortDirection={sortDirection} />
            </StyledTableCell>
            <StyledTableCell align="right" onClick={() => handleSort('totalPnl')} sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)' }}>
              Total P/L<SortIndicator columnKey="totalPnl" sortKey={sortKey} sortDirection={sortDirection} />
            </StyledTableCell>
          </>
        )}
    </TableRow>
  );
}

const symbolGrid = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-2 p-3';

export function HistoricalPending() {
  const { privacyMode } = useLiveData();
  if (privacyMode) return (
    <div className="glass-card animate-pulse" aria-hidden>
      <Bar className="m-3 h-5 w-24" />
      <div className={symbolGrid}>
        {Array.from({ length: 24 }, (_, i) => <Bar key={i} className="h-11" />)}
      </div>
    </div>
  );
  return <PendingTable header={renderHeader(privacyMode, 'totalPnl', 'desc', () => {})} />;
}

export default function HistoricalHoldingsTable({ holdings, privacyMode = false, onSymbolClick }: { holdings: HistoricalHoldingData[]; privacyMode?: boolean; onSymbolClick?: (symbol: string) => void }) {
  const [sortKey, setSortKey] = useState<SortKey>('totalPnl');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  // Sort holdings based on current sort state
  const sortedHoldings = useMemo(() => {
    return [...holdings].sort((a, b) => {
      let aValue: number | string;
      let bValue: number | string;

      switch (sortKey) {
        case 'symbol':
          aValue = a.symbol;
          bValue = b.symbol;
          break;
        case 'quantity':
            aValue = a.quantity;
            bValue = b.quantity;
            break;
        case 'currentValue':
            aValue = a.currentValue;
            bValue = b.currentValue;
            break;
        case 'realizedPnl':
            aValue = a.realizedPnl;
            bValue = b.realizedPnl;
            break;
        case 'unrealizedPnl':
            aValue = a.unrealizedPnl;
            bValue = b.unrealizedPnl;
            break;

        case 'totalPnl':
            aValue = a.totalPnl;
            bValue = b.totalPnl;
            break;
        case 'dividends':
            aValue = a.dividends;
            bValue = b.dividends;
            break;
        default:
          return 0;
      }

      if (typeof aValue === 'string' && typeof bValue === 'string') {
        return sortDirection === 'asc' 
          ? aValue.localeCompare(bValue) 
          : bValue.localeCompare(aValue);
      }

      return sortDirection === 'asc' 
        ? (aValue as number) - (bValue as number) 
        : (bValue as number) - (aValue as number);
    });
  }, [holdings, sortKey, sortDirection]);

  const handleSort = (key: SortKey) => {
    const defaultKey = 'totalPnl';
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

  if (holdings.length === 0) {
      return (
        <EmptyState title="No historical holdings found." />
      );
  }

  // With amounts hidden, only symbols remain. Keep sorting and stock navigation.
  if (privacyMode) return (
    <div className="glass-card max-h-[var(--table-height)] overflow-auto">
      <button className="sticky top-0 flex w-full items-center bg-card px-3 py-3 text-sm" onClick={() => handleSort('symbol')}>
        Symbol<SortIndicator columnKey="symbol" sortKey={sortKey} sortDirection={sortDirection} />
      </button>
      <div className={symbolGrid}>
        {sortedHoldings.map(({ symbol }) => (
          <button key={symbol} onClick={() => onSymbolClick?.(symbol)}
            className="min-h-11 rounded-lg bg-glass-fill px-2 text-sm font-semibold wrap-anywhere hover:bg-muted">
            {symbol}
          </button>
        ))}
      </div>
    </div>
  );

  const formatPnl = (val: number) => {
      if (val === 0) {
          return <span className="text-muted-foreground">{formatCurrency(val, 0, 0)}</span>;
      }
      const isProfit = val > 0;
      return (
          <span className={isProfit ? 'text-gain' : 'text-loss'}>
              {isProfit ? '+' : ''}{formatCurrency(val, 0, 0)}
          </span>
      );
  };

  return (
    <TableContainer component={Paper} className="glass-card glass-card-no-inset animate-fade-in-up scroll-smooth" sx={{ backgroundColor: 'transparent', backgroundImage: 'none', boxShadow: 'none', maxHeight: 'var(--table-height)', overflow: 'auto' }}>
        <Table sx={{ minWidth: 650 }} aria-label="historical holdings table">
            <TableHead sx={{ background: 'var(--card)' }}>
                {renderHeader(privacyMode, sortKey, sortDirection, handleSort)}
            </TableHead>
            <TableBody>
                {sortedHoldings.map((h, i) => {
                    const isProfit = h.totalPnl >= 0;
                    return (
                        <StyledTableRow 
                          key={h.symbol} 
                          sx={{ animationDelay: `${i * 50}ms` }}
                        >
                            <StyledTableCell component="th" scope="row" sx={{ position: 'sticky', left: 0, zIndex: 10, bgcolor: 'var(--card)' }}>
                                <div className="flex items-center gap-1.5 min-w-0">
                                    <button onClick={() => onSymbolClick?.(h.symbol)} className="font-semibold text-foreground hover:text-primary-text hover:underline transition-colors cursor-pointer text-left">
                                        {h.symbol}
                                    </button>
                                </div>
                            </StyledTableCell>
                            {!privacyMode && (
                              <>
                                <StyledTableCell align="right">
                                    <span className="text-subtle">{h.quantity > 0 ? formatNumber(h.quantity, 0, 0) : '-'}</span>
                                </StyledTableCell>
                                <StyledTableCell align="right">
                                    <span className="text-subtle">{h.quantity > 0 ? formatCurrency(h.currentValue, 0, 0) : '-'}</span>
                                </StyledTableCell>
                                <StyledTableCell align="right">
                                    {formatPnl(h.realizedPnl)}
                                </StyledTableCell>
                                <StyledTableCell align="right">
                                    {h.quantity > 0 ? formatPnl(h.unrealizedPnl) : <span className="text-disabled">-</span>}
                                </StyledTableCell>
                                <StyledTableCell align="right">
                                    <span className="text-chart-6-text font-mono font-medium">
                                        {h.dividends > 0 ? formatCurrency(h.dividends, 0, 0) : <span className="text-disabled">-</span>}
                                    </span>
                                </StyledTableCell>
                                <StyledTableCell align="right">
                                    <Chip 
                                        label={`${isProfit && h.totalPnl !== 0 ? '+' : ''}${formatNumber(h.totalPnl, 0, 0)}`}
                                        size="small"
                                        sx={{ 
                                            fontWeight: 'bold', 
                                            fontSize: '0.75rem',
                                            height: '24px',
                                            backgroundColor: h.totalPnl === 0 ? 'color-mix(in srgb, var(--muted-foreground) 15%, transparent)' : isProfit ? 'color-mix(in srgb, var(--success) 15%, transparent)' : 'color-mix(in srgb, var(--destructive) 15%, transparent)',
                                            color: h.totalPnl === 0 ? 'var(--muted-foreground)' : isProfit ? 'var(--gain)' : 'var(--loss)',
                                            border: 'none',
                                        }} 
                                    />
                                </StyledTableCell>
                              </>
                            )}
                        </StyledTableRow>
                    );
                })}
            </TableBody>
        </Table>
    </TableContainer>
  );
}
