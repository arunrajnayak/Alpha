import { Bar } from '@/components/ui/PageSkeleton';
import { ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';
import { PendingRows } from '@/components/ui/TableCells';

export const currentColumns = [
  { key: 'symbol', label: 'Symbol', width: 150, align: 'left', sortable: true },
  { key: 'chart', hiddenOnMobile: true, label: '1Y Chart', width: 120, align: 'center', sortable: false },
  { key: 'quantity', label: 'Qty / Avg', width: 100, align: 'right', sortable: false },
  { key: 'age', label: 'Age', width: 70, align: 'center', sortable: true },
  { key: 'price', label: 'LTP', width: 100, align: 'right', sortable: false },
  { key: 'value', label: 'Current / Invested', width: 130, align: 'right', sortable: false },
  { key: 'weight', label: 'Weight', width: 80, align: 'center', sortable: true },
  { key: 'pnlPercent', label: 'P/L', width: 100, align: 'center', sortable: true },
] as const;

export const historicalColumns = [
  { key: 'symbol', label: 'Symbol', width: 150, align: 'left', sortable: true },
  { key: 'quantity', label: 'Hold Qty', width: 105, align: 'right', sortable: true },
  { key: 'currentValue', label: 'Current Value', width: 132, align: 'right', sortable: true },
  { key: 'realizedPnl', label: 'Realized P/L', width: 125, align: 'right', sortable: true },
  { key: 'unrealizedPnl', label: 'Unrealized P/L', width: 135, align: 'right', sortable: true },
  { key: 'dividends', label: 'Dividends', width: 100, align: 'right', sortable: true },
  { key: 'totalPnl', label: 'Total P/L', width: 120, align: 'right', sortable: true },
] as const;

type Column = (typeof currentColumns | typeof historicalColumns)[number];

export function HoldingsHeader<K extends string>({
  columns,
  sortKey,
  direction,
  onSort,
}: {
  columns: readonly (Exclude<Column, { sortable: true }> | (Column & { sortable: true; key: K }))[];
  sortKey?: K;
  direction?: 'asc' | 'desc';
  onSort?: (key: K) => void;
}) {
  return (
    <tr>
      {columns.map((column) => {
        const active = sortKey === column.key;
        const Icon = !active ? ArrowUpDown : direction === 'asc' ? ArrowUp : ArrowDown;
        return (
          <th
            key={column.key}
            align={column.align}
            style={{ width: column.width }}
            className={column.key === 'chart' ? 'hidden md:table-cell' : undefined}
          >
            {column.sortable && onSort ? (
              <button onClick={() => onSort(column.key)} className="cursor-pointer uppercase hover:text-highlight">
                {column.label}
                <Icon className={active ? 'ml-1 inline' : 'ml-1 inline opacity-30'} size={14} />
              </button>
            ) : (
              column.label
            )}
          </th>
        );
      })}
    </tr>
  );
}

export function HoldingsLoading({ historical = false }) {
  const columns = historical ? historicalColumns : currentColumns;
  return (
    <div className="glass-card glass-card-no-inset max-h-[var(--table-height)] overflow-hidden" aria-busy>
      <table className="holdings-grid">
        <thead>
          <HoldingsHeader columns={columns} />
        </thead>
        <tbody>
          <PendingRows columns={columns} count={16} />
        </tbody>
      </table>
    </div>
  );
}

export function PortfolioLayout({
  actions,
  table,
  children,
}: {
  actions?: React.ReactNode;
  table?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="page-stack" aria-busy={!table}>
      <div className="page-toolbar">
        <h1 className="page-title">
          <span className="gradient-text">Portfolio</span>
        </h1>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {actions ?? (
            <>
              <Bar className="h-9 w-24 sm:w-36" />
              <Bar className="h-9 w-40 rounded-full sm:w-72" />
            </>
          )}
        </div>
      </div>
      <section className="animate-fade-in-up">{table ?? <HoldingsLoading />}</section>
      {children}
    </div>
  );
}
