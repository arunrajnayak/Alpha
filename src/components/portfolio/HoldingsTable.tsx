'use client';

import EmptyState from '@/components/ui/EmptyState';
import { useState, useMemo, memo, forwardRef } from 'react';
import { formatCurrency, formatNumber } from '@/lib/format';
import { PortfolioHolding } from '@/lib/types';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Paper from '@mui/material/Paper';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import SwapVertIcon from '@mui/icons-material/SwapVert';
import { styled } from '@mui/material/styles';
import { TableVirtuoso, TableComponents } from 'react-virtuoso';
import LazySparkline from './LazySparkline';
import { getSectorLabel } from '@/lib/sector-display';

// Threshold for enabling virtualization (only virtualize large tables)
const VIRTUALIZATION_THRESHOLD = 25;

type SortKey = 'symbol' | 'age' | 'weight' | 'pnlPercent';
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

// Memoized chip components for better performance with many rows
const MarketCapChip = memo(function MarketCapChip({ category }: { category?: string }) {
    if (!category) return null;
    let color = 'var(--muted-foreground)';
    let bg = 'color-mix(in srgb, var(--muted-foreground) 10%, transparent)';
    
    switch (category) {
        case 'Large': color = 'var(--info-light)'; bg = 'color-mix(in srgb, var(--info-light) 10%, transparent)'; break; // cyan
        case 'Mid': color = 'var(--brand-highlight-light)'; bg = 'color-mix(in srgb, var(--brand-highlight-light) 10%, transparent)'; break; // violet
        case 'Small': color = 'var(--chart-9-light)'; bg = 'color-mix(in srgb, var(--chart-9-light) 10%, transparent)'; break; // fuchsia
        case 'Micro': color = 'var(--chart-10-light)'; bg = 'color-mix(in srgb, var(--chart-10-light) 10%, transparent)'; break; // lime
        case 'Nano': color = 'var(--nano)'; bg = 'color-mix(in srgb, var(--nano) 10%, transparent)'; break; // salmon
    }

    return (
        <span className="text-[0.55rem] px-1.5 py-0.5 rounded-full uppercase font-medium tracking-wide" style={{ 
            backgroundColor: bg, 
            color: color,
        }}>
            {category}
        </span>
    );
});

const SectorChip = memo(function SectorChip({ sector }: { sector?: string }) {
    if (!sector) return null;
    const displayName = getSectorLabel(sector);
    
    return (
        <span className="text-[0.55rem] px-1.5 py-0.5 rounded-full font-normal tracking-wide truncate max-w-[90px]" style={{ 
            backgroundColor: 'color-mix(in srgb, var(--warning-text) 10%, transparent)',
            color: 'var(--warning)',
        }} title={sector}>
            {displayName}
        </span>
    );
});

const DemergerChip = memo(function DemergerChip({ demerger }: { demerger?: { exDate: string; daysUntil: number } }) {
    if (!demerger) return null;
    return (
        <span
            className="text-[0.55rem] px-1.5 py-0.5 rounded-full font-medium tracking-wide cursor-help"
            style={{
                backgroundColor: 'color-mix(in srgb, var(--warning) 20%, transparent)',
                color: 'var(--warning-text)',
            }}
            title={`Demerger ex-date: ${demerger.exDate} (${demerger.daysUntil} day${demerger.daysUntil !== 1 ? 's' : ''})`}
        >
            Demerger {demerger.daysUntil}d
        </span>
    );
});

// Memoized row component for virtualization
interface HoldingRowProps {
    holding: PortfolioHolding;
    totalPortfolioValue: number;
    index: number;
    privacyMode?: boolean;
    onSymbolClick?: (symbol: string) => void;
}

const HoldingRow = memo(function HoldingRow({ holding: h, totalPortfolioValue, index, privacyMode = false, onSymbolClick }: HoldingRowProps) {
    const avgPrice = h.invested / h.quantity;
    const isProfit = h.pnl >= 0;
    const weight = totalPortfolioValue > 0 ? (h.currentValue / totalPortfolioValue) * 100 : 0;

    return (
        <StyledTableRow sx={{ animationDelay: `${Math.min(index, 10) * 50}ms` }}>
            <StyledTableCell component="th" scope="row" sx={{ position: 'sticky', left: 0, zIndex: 10, bgcolor: 'var(--card)', borderRight: '1px solid var(--border-subtle)' }}>
                <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                        <button onClick={() => onSymbolClick?.(h.symbol)} className="font-semibold text-foreground hover:text-primary-text hover:underline transition-colors cursor-pointer text-left">
                            {h.symbol}
                        </button>
                    </div>
                    <div className="hidden md:flex gap-1 flex-wrap">
                        <MarketCapChip category={h.marketCapCategory} />
                        <SectorChip sector={h.sector} />
                        <DemergerChip demerger={h.upcomingDemerger} />
                    </div>
                </div>
            </StyledTableCell>
            <StyledTableCell align="center" className="hidden md:table-cell" sx={{ display: { xs: 'none', md: 'table-cell' }, borderRight: '1px solid var(--border-subtle)' }}>
                <LazySparkline
                    symbol={h.symbol}
                    initialData={h.priceHistory && h.priceHistory.length > 0 ? h.priceHistory : undefined}
                />
            </StyledTableCell>
            {!privacyMode && (
              <StyledTableCell align="right" sx={{ borderRight: '1px solid var(--border-subtle)' }}>
                  <div className="flex flex-col">
                      <span className="text-subtle">{formatNumber(h.quantity, 0, 0)}</span>
                      <span className="text-dim text-xs">{formatCurrency(avgPrice, 2, 2)}</span>
                  </div>
              </StyledTableCell>
            )}
            <StyledTableCell align="center" sx={{ borderRight: '1px solid var(--border-subtle)' }}>
                <span className="text-subtle text-sm">
                    {typeof h.holdingPeriodDays === 'number' ? `${h.holdingPeriodDays}d` : '-'}
                </span>
            </StyledTableCell>
            <StyledTableCell align="right" sx={{ borderRight: '1px solid var(--border-subtle)' }}>
                {formatCurrency(h.price, 2, 2)}
            </StyledTableCell>
            {!privacyMode && (
              <StyledTableCell align="right" sx={{ borderRight: '1px solid var(--border-subtle)' }}>
                  <div className="flex flex-col">
                      <span className="text-foreground">{formatCurrency(h.currentValue)}</span>
                      <span className="text-dim text-xs">{formatCurrency(h.invested)}</span>
                  </div>
              </StyledTableCell>
            )}
            <StyledTableCell align="center" sx={{ borderRight: '1px solid var(--border-subtle)' }}>
                <Chip
                    label={`${weight.toFixed(1)}%`}
                    size="small"
                    sx={{
                        fontWeight: 600,
                        fontSize: '0.75rem',
                        backgroundColor: 'color-mix(in srgb, var(--accent-indigo) 15%, transparent)',
                        color: 'var(--brand-secondary-light)',
                        height: '24px',
                        border: 'none',
                    }}
                />
            </StyledTableCell>
            <StyledTableCell align="center">
                <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <Chip
                        label={`${isProfit ? '▲' : '▼'} ${Math.abs(h.pnlPercent).toFixed(2)}%`}
                        size="small"
                        sx={{
                            fontWeight: 'bold',
                            fontSize: '0.75rem',
                            height: '24px',
                            backgroundColor: isProfit ? 'color-mix(in srgb, var(--success) 15%, transparent)' : 'color-mix(in srgb, var(--destructive) 15%, transparent)',
                            color: isProfit ? 'var(--gain)' : 'var(--loss)',
                            border: 'none',
                            boxShadow: isProfit ? '0 1px 2px color-mix(in srgb, var(--success) 20%, transparent)' : '0 1px 2px color-mix(in srgb, var(--destructive) 20%, transparent)'
                        }}
                    />
                    {!privacyMode && (
                      <span className={`text-xs mt-1 ${isProfit ? 'text-gain/70' : 'text-loss/70'}`}>
                          {(isProfit ? '+' : '') + formatCurrency(h.pnl)}
                      </span>
                    )}
                </Box>
            </StyledTableCell>
        </StyledTableRow>
    );
});

export default function HoldingsTable({ holdings, privacyMode = false, onSymbolClick }: { holdings: PortfolioHolding[]; privacyMode?: boolean; onSymbolClick?: (symbol: string) => void }) {
  const [sortKey, setSortKey] = useState<SortKey>('weight');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  // Calculate total portfolio value for weight calculation
  const totalPortfolioValue = useMemo(() => {
    return holdings.reduce((sum, h) => sum + h.currentValue, 0);
  }, [holdings]);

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
        case 'age':
          aValue = a.holdingPeriodDays ?? 0;
          bValue = b.holdingPeriodDays ?? 0;
          break;
        case 'weight':
          aValue = a.currentValue / totalPortfolioValue;
          bValue = b.currentValue / totalPortfolioValue;
          break;
        case 'pnlPercent':
          aValue = a.pnlPercent;
          bValue = b.pnlPercent;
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
  }, [holdings, sortKey, sortDirection, totalPortfolioValue]);

  const handleSort = (key: SortKey) => {
    const defaultKey = 'weight';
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

  // TableVirtuoso components for virtualized rendering
  const VirtuosoTableComponents: TableComponents<PortfolioHolding> = useMemo(() => {
    const VirtuosoScroller = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>((props, ref) => (
      <TableContainer 
        component={Paper} 
        {...props} 
        ref={ref} 
        className="scroll-smooth" 
        sx={{ backgroundColor: 'transparent', backgroundImage: 'none', boxShadow: 'none' }}
      />
    ));
    VirtuosoScroller.displayName = 'VirtuosoScroller';

    const VirtuosoTableHead = forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>((props, ref) => (
      <TableHead {...props} ref={ref} sx={{ background: 'var(--card)' }} />
    ));
    VirtuosoTableHead.displayName = 'VirtuosoTableHead';

    const VirtuosoTableBody = forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>((props, ref) => (
      <TableBody {...props} ref={ref} />
    ));
    VirtuosoTableBody.displayName = 'VirtuosoTableBody';

    return {
      Scroller: VirtuosoScroller,
      Table: (props) => (
        <Table {...props} sx={{ minWidth: 650, borderCollapse: 'separate', tableLayout: 'fixed' }} />
      ),
      TableHead: VirtuosoTableHead,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      TableRow: ({ item, ...props }) => <StyledTableRow {...props} />,
      TableBody: VirtuosoTableBody,
    };
  }, []);

  // Header row for virtualized table
  const fixedHeaderContent = () => (
    <TableRow>
      <StyledTableCell onClick={() => handleSort('symbol')} sx={{ position: 'sticky', left: 0, top: 0, zIndex: 20, bgcolor: 'var(--card)', width: { xs: 118, sm: 150 } }}>
        Symbol<SortIndicator columnKey="symbol" sortKey={sortKey} sortDirection={sortDirection} />
      </StyledTableCell>
      <StyledTableCell align="center" className="hidden md:table-cell" sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)', cursor: 'default', '&:hover': { color: 'var(--muted-foreground)' }, display: { xs: 'none', md: 'table-cell' }, width: 120 }}>
        1Y Chart
      </StyledTableCell>
      {!privacyMode && (
        <StyledTableCell align="right" sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)', cursor: 'default', '&:hover': { color: 'var(--muted-foreground)' }, width: 100 }}>
          Qty / Avg
        </StyledTableCell>
      )}
      <StyledTableCell align="center" onClick={() => handleSort('age')} sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)', width: 70 }}>
        Age<SortIndicator columnKey="age" sortKey={sortKey} sortDirection={sortDirection} />
      </StyledTableCell>
      <StyledTableCell align="right" sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)', cursor: 'default', '&:hover': { color: 'var(--muted-foreground)' }, width: 100 }}>
        LTP
      </StyledTableCell>
      {!privacyMode && (
        <StyledTableCell align="right" sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)', cursor: 'default', '&:hover': { color: 'var(--muted-foreground)' }, width: 130 }}>
          Current / Invested
        </StyledTableCell>
      )}
      <StyledTableCell align="center" onClick={() => handleSort('weight')} sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)', width: 80 }}>
        Weight<SortIndicator columnKey="weight" sortKey={sortKey} sortDirection={sortDirection} />
      </StyledTableCell>
      <StyledTableCell align="center" onClick={() => handleSort('pnlPercent')} sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)', width: 100 }}>
        P/L<SortIndicator columnKey="pnlPercent" sortKey={sortKey} sortDirection={sortDirection} />
      </StyledTableCell>
    </TableRow>
  );

  if (holdings.length === 0) {
      return (
        <EmptyState title="No holdings found." />
      );
  }

  // Use virtualization for large portfolios
  if (sortedHoldings.length > VIRTUALIZATION_THRESHOLD) {
    return (
      <div className="glass-card glass-card-no-inset animate-fade-in-up" style={{ height: 'var(--table-height)' }}>
        <TableVirtuoso
          data={sortedHoldings}
          components={VirtuosoTableComponents}
          fixedHeaderContent={fixedHeaderContent}
          itemContent={(index, h) => (
            <>
              <StyledTableCell component="th" scope="row" sx={{ position: 'sticky', left: 0, zIndex: 10, bgcolor: 'var(--card)', borderRight: '1px solid var(--border-subtle)' }}>
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button onClick={() => onSymbolClick?.(h.symbol)} className="font-semibold text-foreground hover:text-primary-text hover:underline transition-colors cursor-pointer text-left">{h.symbol}</button>
                  </div>
                  <div className="hidden md:flex gap-1 flex-wrap">
                    <MarketCapChip category={h.marketCapCategory} />
                    <SectorChip sector={h.sector} />
                  </div>
                </div>
              </StyledTableCell>
              <StyledTableCell align="center" className="hidden md:table-cell" sx={{ display: { xs: 'none', md: 'table-cell' }, borderRight: '1px solid var(--border-subtle)' }}>
                <LazySparkline symbol={h.symbol} initialData={h.priceHistory && h.priceHistory.length > 0 ? h.priceHistory : undefined} />
              </StyledTableCell>
              {!privacyMode && (
                <StyledTableCell align="right" sx={{ borderRight: '1px solid var(--border-subtle)' }}>
                  <div className="flex flex-col">
                    <span className="text-subtle">{formatNumber(h.quantity, 0, 0)}</span>
                    <span className="text-dim text-xs">{formatCurrency(h.invested / h.quantity, 2, 2)}</span>
                  </div>
                </StyledTableCell>
              )}
              <StyledTableCell align="center" sx={{ borderRight: '1px solid var(--border-subtle)' }}>
                <span className="text-subtle text-sm">
                  {typeof h.holdingPeriodDays === 'number' ? `${h.holdingPeriodDays}d` : '-'}
                </span>
              </StyledTableCell>
              <StyledTableCell align="right" sx={{ borderRight: '1px solid var(--border-subtle)' }}>
                {formatCurrency(h.price, 2, 2)}
              </StyledTableCell>
              {!privacyMode && (
                <StyledTableCell align="right" sx={{ borderRight: '1px solid var(--border-subtle)' }}>
                  <div className="flex flex-col">
                    <span className="text-foreground">{formatCurrency(h.currentValue)}</span>
                    <span className="text-dim text-xs">{formatCurrency(h.invested)}</span>
                  </div>
                </StyledTableCell>
              )}
              <StyledTableCell align="center" sx={{ borderRight: '1px solid var(--border-subtle)' }}>
                <Chip label={`${(totalPortfolioValue > 0 ? (h.currentValue / totalPortfolioValue) * 100 : 0).toFixed(1)}%`} size="small" sx={{ fontWeight: 600, fontSize: '0.75rem', backgroundColor: 'color-mix(in srgb, var(--accent-indigo) 15%, transparent)', color: 'var(--brand-secondary-light)', height: '24px', border: 'none' }} />
              </StyledTableCell>
              <StyledTableCell align="center">
                <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <Chip label={`${h.pnl >= 0 ? '▲' : '▼'} ${Math.abs(h.pnlPercent).toFixed(2)}%`} size="small" sx={{ fontWeight: 'bold', fontSize: '0.75rem', height: '24px', backgroundColor: h.pnl >= 0 ? 'color-mix(in srgb, var(--success) 15%, transparent)' : 'color-mix(in srgb, var(--destructive) 15%, transparent)', color: h.pnl >= 0 ? 'var(--gain)' : 'var(--loss)', border: 'none', boxShadow: h.pnl >= 0 ? '0 1px 2px color-mix(in srgb, var(--success) 20%, transparent)' : '0 1px 2px color-mix(in srgb, var(--destructive) 20%, transparent)' }} />
                  {!privacyMode && (
                    <span className={`text-xs mt-1 ${h.pnl >= 0 ? 'text-gain/70' : 'text-loss/70'}`}>{(h.pnl >= 0 ? '+' : '') + formatCurrency(h.pnl)}</span>
                  )}
                </Box>
              </StyledTableCell>
            </>
          )}
        />
      </div>
    );
  }

  // Standard table for smaller portfolios (better for animation, no virtualization overhead)
  return (
    <TableContainer component={Paper} className="glass-card glass-card-no-inset animate-fade-in-up scroll-smooth" sx={{ backgroundColor: 'transparent', backgroundImage: 'none', boxShadow: 'none', maxHeight: 'var(--table-height)', overflow: 'auto' }}>
        <Table sx={{ minWidth: 650 }} aria-label="holdings table">
            <TableHead sx={{ background: 'var(--card)' }}>
                <TableRow>
                    <StyledTableCell onClick={() => handleSort('symbol')} sx={{ position: 'sticky', left: 0, top: 0, zIndex: 20, bgcolor: 'var(--card)' }}>
                      Symbol<SortIndicator columnKey="symbol" sortKey={sortKey} sortDirection={sortDirection} />
                    </StyledTableCell>
                    <StyledTableCell align="center" className="hidden md:table-cell" sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)', cursor: 'default', '&:hover': { color: 'var(--muted-foreground)' }, display: { xs: 'none', md: 'table-cell' } }}>
                      1Y Chart
                    </StyledTableCell>
                    {!privacyMode && (
                      <StyledTableCell align="right" sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)', cursor: 'default', '&:hover': { color: 'var(--muted-foreground)' } }}>
                        Qty / Avg
                      </StyledTableCell>
                    )}
                    <StyledTableCell align="center" onClick={() => handleSort('age')} sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)' }}>
                      Age<SortIndicator columnKey="age" sortKey={sortKey} sortDirection={sortDirection} />
                    </StyledTableCell>
                    <StyledTableCell align="right" sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)', cursor: 'default', '&:hover': { color: 'var(--muted-foreground)' } }}>
                      LTP
                    </StyledTableCell>
                    {!privacyMode && (
                      <StyledTableCell align="right" sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)', cursor: 'default', '&:hover': { color: 'var(--muted-foreground)' } }}>
                        Current / Invested
                      </StyledTableCell>
                    )}
                    <StyledTableCell align="center" onClick={() => handleSort('weight')} sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)' }}>
                      Weight<SortIndicator columnKey="weight" sortKey={sortKey} sortDirection={sortDirection} />
                    </StyledTableCell>
                    <StyledTableCell align="center" onClick={() => handleSort('pnlPercent')} sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'var(--card)' }}>
                      P/L<SortIndicator columnKey="pnlPercent" sortKey={sortKey} sortDirection={sortDirection} />
                    </StyledTableCell>
                </TableRow>
            </TableHead>
            <TableBody>
                {sortedHoldings.map((h, i) => (
                    <HoldingRow key={h.symbol} holding={h} totalPortfolioValue={totalPortfolioValue} index={i} privacyMode={privacyMode} onSymbolClick={onSymbolClick} />
                ))}
            </TableBody>
        </Table>
    </TableContainer>
  );
}
