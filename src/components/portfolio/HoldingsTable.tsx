'use client';

import { PendingTable } from '@/components/ui/PendingTable';
import { AnimatedRow, RevealCard } from '@/components/ui/MotionPrimitives';
import { useLiveData } from '@/context/LiveDataContext';
import EmptyState from '@/components/ui/EmptyState';
import { useState, useMemo, memo, forwardRef } from 'react';
import { formatCurrency, formatNumber } from '@/lib/format';
import { PortfolioHolding } from '@/lib/types';
import { Chip } from '@heroui/react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { TableVirtuoso, TableComponents } from 'react-virtuoso';
import LazySparkline from './LazySparkline';
import { getSectorLabel } from '@/lib/sector-display';

const VIRTUALIZATION_THRESHOLD = 25;

type SortKey = 'symbol' | 'age' | 'weight' | 'pnlPercent';
type SortDirection = 'asc' | 'desc';

const SortIndicator = memo(function SortIndicator({
  columnKey,
  sortKey,
  sortDirection,
}: {
  columnKey: SortKey;
  sortKey: SortKey;
  sortDirection: SortDirection;
}) {
  if (sortKey !== columnKey) {
    return <ArrowUpDown className="size-3.5 ml-1 opacity-30 inline align-middle alpha-sort" aria-hidden />;
  }
  return sortDirection === 'asc' ? (
    <ArrowUp className="size-3.5 ml-1 inline align-middle alpha-sort" aria-hidden />
  ) : (
    <ArrowDown className="size-3.5 ml-1 inline align-middle alpha-sort" aria-hidden />
  );
});

const MarketCapChip = memo(function MarketCapChip({ category }: { category?: string }) {
  if (!category) return null;
  let color = 'var(--muted-foreground)';
  let bg = 'color-mix(in srgb, var(--muted-foreground) 10%, transparent)';

  switch (category) {
    case 'Large':
      color = 'var(--info-light)';
      bg = 'color-mix(in srgb, var(--info-light) 10%, transparent)';
      break;
    case 'Mid':
      color = 'var(--brand-highlight-light)';
      bg = 'color-mix(in srgb, var(--brand-highlight-light) 10%, transparent)';
      break;
    case 'Small':
      color = 'var(--chart-9-light)';
      bg = 'color-mix(in srgb, var(--chart-9-light) 10%, transparent)';
      break;
    case 'Micro':
      color = 'var(--chart-10-light)';
      bg = 'color-mix(in srgb, var(--chart-10-light) 10%, transparent)';
      break;
    case 'Nano':
      color = 'var(--nano)';
      bg = 'color-mix(in srgb, var(--nano) 10%, transparent)';
      break;
  }

  return (
    <span
      className="text-[0.55rem] px-1.5 py-0.5 rounded-full uppercase font-medium tracking-wide"
      style={{ backgroundColor: bg, color }}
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
      className="text-[0.55rem] px-1.5 py-0.5 rounded-full font-normal tracking-wide truncate max-w-[90px] bg-warning-text/10 text-warning"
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
      className="text-[0.55rem] px-1.5 py-0.5 rounded-full font-medium tracking-wide cursor-help bg-warning/20 text-warning-text"
      title={`Demerger ex-date: ${demerger.exDate} (${demerger.daysUntil} day${demerger.daysUntil !== 1 ? 's' : ''})`}
    >
      Demerger {demerger.daysUntil}d
    </span>
  );
});

function HoldingCells({
  holding: h,
  totalPortfolioValue,
  privacyMode,
  onSymbolClick,
  showDemerger,
}: {
  holding: PortfolioHolding;
  totalPortfolioValue: number;
  privacyMode: boolean;
  onSymbolClick?: (symbol: string) => void;
  showDemerger: boolean;
}) {
  const isProfit = h.pnl >= 0;
  const weight = totalPortfolioValue > 0 ? (h.currentValue / totalPortfolioValue) * 100 : 0;

  return (
    <>
      <th scope="row" className="sticky left-0 z-10 bg-card border-r border-border-subtle font-normal">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              onClick={() => onSymbolClick?.(h.symbol)}
              className="font-semibold text-foreground hover:text-primary-text hover:underline transition-colors cursor-pointer text-left max-md:wrap-anywhere"
            >
              {h.symbol}
            </button>
          </div>
          <div className="hidden md:flex gap-1 flex-wrap">
            <MarketCapChip category={h.marketCapCategory} />
            <SectorChip sector={h.sector} />
            {showDemerger && <DemergerChip demerger={h.upcomingDemerger} />}
          </div>
        </div>
      </th>
      <td align="center" className="max-md:hidden! border-r border-border-subtle">
        <LazySparkline
          symbol={h.symbol}
          initialData={h.priceHistory && h.priceHistory.length > 0 ? h.priceHistory : undefined}
        />
      </td>
      {!privacyMode && (
        <td align="right" className="border-r border-border-subtle">
          <div className="flex flex-col">
            <span className="text-subtle">{formatNumber(h.quantity, 0, 0)}</span>
            <span className="text-dim text-xs">{formatCurrency(h.invested / h.quantity, 2, 2)}</span>
          </div>
        </td>
      )}
      <td align="center" className="border-r border-border-subtle">
        <span className="text-subtle text-sm">
          {typeof h.holdingPeriodDays === 'number' ? `${h.holdingPeriodDays}d` : '-'}
        </span>
      </td>
      <td align="right" className="border-r border-border-subtle">
        {formatCurrency(h.price, 2, 2)}
      </td>
      {!privacyMode && (
        <td align="right" className="border-r border-border-subtle">
          <div className="flex flex-col">
            <span className="text-foreground">{formatCurrency(h.currentValue)}</span>
            <span className="text-dim text-xs">{formatCurrency(h.invested)}</span>
          </div>
        </td>
      )}
      <td align="center" className="border-r border-border-subtle">
        <Chip
          size="sm"
          variant="soft"
          className="h-6 px-2.5 rounded-full text-xs font-semibold tabular-nums bg-brand-secondary/15 text-brand-secondary-light border-0"
        >
          <Chip.Label className="px-0">{weight.toFixed(1)}%</Chip.Label>
        </Chip>
      </td>
      <td align="center">
        <div className="flex flex-col items-center">
          <Chip
            size="sm"
            variant="soft"
            color={isProfit ? 'success' : 'danger'}
            className={`h-6 px-2.5 rounded-full text-xs font-bold tabular-nums border-0 ${
              isProfit
                ? 'bg-success/15 text-gain shadow-[0_1px_2px_color-mix(in_srgb,var(--success)_20%,transparent)]'
                : 'bg-destructive/15 text-loss shadow-[0_1px_2px_color-mix(in_srgb,var(--destructive)_20%,transparent)]'
            }`}
          >
            <Chip.Label className="px-0">
              {isProfit ? '▲' : '▼'} {Math.abs(h.pnlPercent).toFixed(2)}%
            </Chip.Label>
          </Chip>
          {!privacyMode && (
            <span className={`text-xs mt-1 ${isProfit ? 'text-gain/70' : 'text-loss/70'}`}>
              {(isProfit ? '+' : '') + formatCurrency(h.pnl)}
            </span>
          )}
        </div>
      </td>
    </>
  );
}

const HoldingRow = memo(function HoldingRow({
  holding,
  totalPortfolioValue,
  privacyMode = false,
  onSymbolClick,
}: {
  holding: PortfolioHolding;
  totalPortfolioValue: number;
  privacyMode?: boolean;
  onSymbolClick?: (symbol: string) => void;
}) {
  return (
    <AnimatedRow className="hover:bg-highlight/[0.02] transition-colors">
      <HoldingCells
        holding={holding}
        totalPortfolioValue={totalPortfolioValue}
        privacyMode={privacyMode}
        onSymbolClick={onSymbolClick}
        showDemerger
      />
    </AnimatedRow>
  );
});

function renderHeader(
  privacyMode: boolean,
  sortKey: SortKey,
  sortDirection: SortDirection,
  handleSort: (key: SortKey) => void
) {
  return (
    <tr>
      <th
        scope="col"
        onClick={() => handleSort('symbol')}
        className="sticky left-0 top-0 z-20 bg-card cursor-pointer select-none whitespace-nowrap w-[118px] sm:w-[150px]"
      >
        Symbol
        <SortIndicator columnKey="symbol" sortKey={sortKey} sortDirection={sortDirection} />
      </th>
      <th
        scope="col"
        align="center"
        className="max-md:hidden! sticky top-0 z-10 bg-card w-[120px] hover:!text-muted-foreground"
      >
        1Y Chart
      </th>
      {!privacyMode && (
        <th
          scope="col"
          align="right"
          className="sticky top-0 z-10 bg-card w-[100px] hover:!text-muted-foreground"
        >
          Qty / Avg
        </th>
      )}
      <th
        scope="col"
        align="center"
        onClick={() => handleSort('age')}
        className="sticky top-0 z-10 bg-card cursor-pointer select-none whitespace-nowrap w-[70px]"
      >
        Age
        <SortIndicator columnKey="age" sortKey={sortKey} sortDirection={sortDirection} />
      </th>
      <th
        scope="col"
        align="right"
        className="sticky top-0 z-10 bg-card w-[100px] hover:!text-muted-foreground"
      >
        LTP
      </th>
      {!privacyMode && (
        <th
          scope="col"
          align="right"
          className="sticky top-0 z-10 bg-card w-[130px] hover:!text-muted-foreground"
        >
          Current / Invested
        </th>
      )}
      <th
        scope="col"
        align="center"
        onClick={() => handleSort('weight')}
        className="sticky top-0 z-10 bg-card cursor-pointer select-none whitespace-nowrap w-[80px]"
      >
        Weight
        <SortIndicator columnKey="weight" sortKey={sortKey} sortDirection={sortDirection} />
      </th>
      <th
        scope="col"
        align="center"
        onClick={() => handleSort('pnlPercent')}
        className="sticky top-0 z-10 bg-card cursor-pointer select-none whitespace-nowrap w-[100px]"
      >
        P/L
        <SortIndicator columnKey="pnlPercent" sortKey={sortKey} sortDirection={sortDirection} />
      </th>
    </tr>
  );
}

export function HoldingsPending() {
  const { privacyMode } = useLiveData();
  return <PendingTable tableClassName="alpha-table compact-rows min-w-max" header={renderHeader(privacyMode, 'weight', 'desc', () => {})} />;
}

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

  const totalPortfolioValue = useMemo(
    () => holdings.reduce((sum, h) => sum + h.currentValue, 0),
    [holdings]
  );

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

  const VirtuosoTableComponents: TableComponents<PortfolioHolding> = useMemo(() => {
    const VirtuosoScroller = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
      (props, ref) => (
        <div {...props} ref={ref} className={`scroll-smooth overflow-auto ${props.className ?? ''}`} />
      )
    );
    VirtuosoScroller.displayName = 'VirtuosoScroller';

    const VirtuosoTableHead = forwardRef<
      HTMLTableSectionElement,
      React.HTMLAttributes<HTMLTableSectionElement>
    >((props, ref) => <thead {...props} ref={ref} className="bg-card" />);
    VirtuosoTableHead.displayName = 'VirtuosoTableHead';

    const VirtuosoTableBody = forwardRef<
      HTMLTableSectionElement,
      React.HTMLAttributes<HTMLTableSectionElement>
    >((props, ref) => <tbody {...props} ref={ref} />);
    VirtuosoTableBody.displayName = 'VirtuosoTableBody';

    return {
      Scroller: VirtuosoScroller,
      Table: (props) => (
        <table
          {...props}
          className="alpha-table compact-rows min-w-[650px] border-separate border-spacing-0 table-fixed"
        />
      ),
      TableHead: VirtuosoTableHead,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      TableRow: ({ item, ...props }) => <tr {...props} className="hover:bg-highlight/[0.02] transition-colors" />,
      TableBody: VirtuosoTableBody,
    };
  }, []);

  const fixedHeaderContent = () => renderHeader(privacyMode, sortKey, sortDirection, handleSort);

  if (holdings.length === 0) {
    return <EmptyState title="No holdings found." />;
  }

  if (sortedHoldings.length > VIRTUALIZATION_THRESHOLD) {
    return (
      <RevealCard immediate className="glass-card glass-card-no-inset" style={{ height: 'var(--table-height)' }}>
        <TableVirtuoso
          data={sortedHoldings}
          components={VirtuosoTableComponents}
          fixedHeaderContent={fixedHeaderContent}
          itemContent={(_index, h) => (
            <HoldingCells
              holding={h}
              totalPortfolioValue={totalPortfolioValue}
              privacyMode={privacyMode}
              onSymbolClick={onSymbolClick}
              showDemerger={false}
            />
          )}
        />
      </RevealCard>
    );
  }

  return (
    <RevealCard immediate className="glass-card glass-card-no-inset scroll-smooth overflow-auto! max-h-[var(--table-height)]">
      <table className="alpha-table compact-rows min-w-[650px]" aria-label="holdings table">
        <thead className="bg-card">{fixedHeaderContent()}</thead>
        <tbody>
          {sortedHoldings.map((h) => (
            <HoldingRow
              key={h.symbol}
              holding={h}
              totalPortfolioValue={totalPortfolioValue}
              privacyMode={privacyMode}
              onSymbolClick={onSymbolClick}
            />
          ))}
        </tbody>
      </table>
    </RevealCard>
  );
}
