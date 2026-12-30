'use client';

import { HoldingsHeader, currentColumns } from './HoldingsGrid';
import { TableCells } from '@/components/ui/TableCells';
import EmptyState from '@/components/ui/EmptyState';
import { useState, useMemo, memo } from 'react';
import { formatCurrency, formatNumber } from '@/lib/format';
import { PortfolioHolding } from '@/lib/types';
import { TableVirtuoso, TableComponents } from 'react-virtuoso';
import LazySparkline from './LazySparkline';
import { getSectorLabel } from '@/lib/sector-display';

// Threshold for enabling virtualization (only virtualize large tables)
const VIRTUALIZATION_THRESHOLD = 25;

type SortKey = 'symbol' | 'age' | 'weight' | 'pnlPercent';
type SortDirection = 'asc' | 'desc';

const MarketCapChip = memo(function MarketCapChip({ category }: { category?: string }) {
  if (!category) return null;
  let color = 'var(--muted-foreground)';
  let bg = 'color-mix(in srgb, var(--muted-foreground) 10%, transparent)';

  switch (category) {
    case 'Large':
      color = 'var(--info-light)';
      bg = 'color-mix(in srgb, var(--info-light) 10%, transparent)';
      break; // cyan
    case 'Mid':
      color = 'var(--brand-highlight-light)';
      bg = 'color-mix(in srgb, var(--brand-highlight-light) 10%, transparent)';
      break; // violet
    case 'Small':
      color = 'var(--chart-9-light)';
      bg = 'color-mix(in srgb, var(--chart-9-light) 10%, transparent)';
      break; // fuchsia
    case 'Micro':
      color = 'var(--chart-10-light)';
      bg = 'color-mix(in srgb, var(--chart-10-light) 10%, transparent)';
      break; // lime
    case 'Nano':
      color = 'var(--nano)';
      bg = 'color-mix(in srgb, var(--nano) 10%, transparent)';
      break; // salmon
  }

  return (
    <span
      className="text-[0.55rem] px-1.5 py-0.5 rounded-full uppercase font-medium tracking-wide"
      style={{
        backgroundColor: bg,
        color: color,
      }}
    >
      {category}
    </span>
  );
});

const SectorChip = memo(function SectorChip({ sector }: { sector?: string }) {
  if (!sector) return null;
  const displayName = getSectorLabel(sector);

  return (
    <span
      className="text-[0.55rem] px-1.5 py-0.5 rounded-full font-normal tracking-wide truncate max-w-[90px]"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--warning-text) 10%, transparent)',
        color: 'var(--warning)',
      }}
      title={sector}
    >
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
  privacyMode?: boolean;
  onSymbolClick?: (symbol: string) => void;
}

const MASK = '••••';

const HoldingRow = memo(function HoldingRow({
  holding: h,
  totalPortfolioValue,
  privacyMode = false,
  onSymbolClick,
}: HoldingRowProps) {
  const avgPrice = h.invested / h.quantity;
  const isProfit = h.pnl >= 0;
  const weight = totalPortfolioValue > 0 ? (h.currentValue / totalPortfolioValue) * 100 : 0;

  return (
    <TableCells
      columns={currentColumns}
      cells={{
        symbol: (
          <th scope="row">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  onClick={() => onSymbolClick?.(h.symbol)}
                  className="font-semibold text-foreground hover:text-primary-text hover:underline transition-colors cursor-pointer text-left"
                >
                  {h.symbol}
                </button>
              </div>
              <div className="hidden md:flex gap-1 flex-wrap">
                <MarketCapChip category={h.marketCapCategory} />
                <SectorChip sector={h.sector} />
                <DemergerChip demerger={h.upcomingDemerger} />
              </div>
            </div>
          </th>
        ),
        chart: (
          <td align="center" className="hidden md:table-cell">
            <LazySparkline
              symbol={h.symbol}
              initialData={h.priceHistory && h.priceHistory.length > 0 ? h.priceHistory : undefined}
            />
          </td>
        ),
        quantity: (
          <td align="right">
            <div className="flex flex-col">
              <span className="text-subtle">{privacyMode ? MASK : formatNumber(h.quantity, 0, 0)}</span>
              <span className="text-dim text-xs">{privacyMode ? MASK : formatCurrency(avgPrice, 2, 2)}</span>
            </div>
          </td>
        ),
        age: (
          <td align="center">
            <span className="text-subtle text-sm">
              {typeof h.holdingPeriodDays === 'number' ? `${h.holdingPeriodDays}d` : '-'}
            </span>
          </td>
        ),
        price: <td align="right">{formatCurrency(h.price, 2, 2)}</td>,
        value: (
          <td align="right">
            <div className="flex flex-col">
              <span className="text-foreground">{privacyMode ? MASK : formatCurrency(h.currentValue)}</span>
              <span className="text-dim text-xs">{privacyMode ? MASK : formatCurrency(h.invested)}</span>
            </div>
          </td>
        ),
        weight: (
          <td align="center">
            <span
              className="inline-flex items-center rounded-full px-2 whitespace-nowrap"
              style={{
                fontWeight: 600,
                fontSize: '0.75rem',
                backgroundColor: 'color-mix(in srgb, var(--accent-indigo) 15%, transparent)',
                color: 'var(--brand-secondary-light)',
                height: '24px',
                border: 'none',
              }}
            >{`${weight.toFixed(1)}%`}</span>
          </td>
        ),
        pnlPercent: (
          <td align="center">
            <div className="flex flex-col items-center">
              <span
                className="inline-flex items-center rounded-full px-2 whitespace-nowrap"
                style={{
                  fontWeight: 'bold',
                  fontSize: '0.75rem',
                  height: '24px',
                  backgroundColor: isProfit
                    ? 'color-mix(in srgb, var(--success) 15%, transparent)'
                    : 'color-mix(in srgb, var(--destructive) 15%, transparent)',
                  color: isProfit ? 'var(--gain)' : 'var(--loss)',
                  border: 'none',
                  boxShadow: isProfit
                    ? '0 1px 2px color-mix(in srgb, var(--success) 20%, transparent)'
                    : '0 1px 2px color-mix(in srgb, var(--destructive) 20%, transparent)',
                }}
              >{`${isProfit ? '▲' : '▼'} ${Math.abs(h.pnlPercent).toFixed(2)}%`}</span>
              <span className={`text-xs mt-1 ${isProfit ? 'text-gain/70' : 'text-loss/70'}`}>
                {privacyMode ? MASK : (isProfit ? '+' : '') + formatCurrency(h.pnl)}
              </span>
            </div>
          </td>
        ),
      }}
    />
  );
});

const tableComponents: TableComponents<PortfolioHolding> = {
  Table: ({ children, style }) => (
    <table style={style} className="holdings-grid table-fixed">
      {children}
    </table>
  ),
};

export default function HoldingsTable({
  holdings,
  privacyMode = false,
  onSymbolClick,
}: {
  holdings: PortfolioHolding[];
  privacyMode?: boolean;
  onSymbolClick?: (symbol: string) => void;
}) {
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
        return sortDirection === 'asc' ? aValue.localeCompare(bValue) : bValue.localeCompare(aValue);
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

  const fixedHeaderContent = () => (
    <HoldingsHeader columns={currentColumns} sortKey={sortKey} direction={sortDirection} onSort={handleSort} />
  );

  if (holdings.length === 0) {
    return <EmptyState title="No holdings found." />;
  }

  // Use virtualization for large portfolios
  if (sortedHoldings.length > VIRTUALIZATION_THRESHOLD) {
    return (
      <div className="glass-card glass-card-no-inset animate-fade-in-up" style={{ height: 'var(--table-height)' }}>
        <TableVirtuoso
          data={sortedHoldings}
          components={tableComponents}
          computeItemKey={(_, holding) => holding.symbol}
          fixedHeaderContent={fixedHeaderContent}
          itemContent={(_, h) => (
            <HoldingRow
              holding={h}
              totalPortfolioValue={totalPortfolioValue}
              privacyMode={privacyMode}
              onSymbolClick={onSymbolClick}
            />
          )}
        />
      </div>
    );
  }

  // Standard table for smaller portfolios (better for animation, no virtualization overhead)
  return (
    <div className="glass-card glass-card-no-inset animate-fade-in-up scroll-smooth max-h-[var(--table-height)] overflow-auto">
      <table className="holdings-grid" aria-label="holdings table">
        <thead>{fixedHeaderContent()}</thead>
        <tbody>
          {sortedHoldings.map((h) => (
            <tr key={h.symbol}>
              <HoldingRow
                holding={h}
                totalPortfolioValue={totalPortfolioValue}
                privacyMode={privacyMode}
                onSymbolClick={onSymbolClick}
              />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
