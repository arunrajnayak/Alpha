import { Fragment, type ReactNode } from 'react';
import { ArrowUp, ChevronsUpDown, Info } from 'lucide-react';
import Skeleton from '@/components/ui/Skeleton';

const columns = [
  { key: 'symbol', label: 'Stock', width: 115 },
  { key: 'currentPrice', label: 'LTP / Change', width: 125 },
  { key: 'sparkline', label: 'Day Sparkline', width: 110, static: true },
  { key: 'range', label: 'Day Range', width: 150, static: true },
  { key: 'recoveryFromLowPct', label: 'From Day Low', width: 115, hint: "Percentage recovered from today's lowest price" },
  { key: 'fallFromHighPct', label: 'From Day High', width: 115, hint: "Percentage dropped from today's highest price" },
  { key: 'distAthPct', label: 'From ATH', width: 105, hint: 'Percentage distance from all-time high' },
  { key: 'rvol', label: 'Volume', width: 110, hint: "Volume relative to the 30-day average. At least 2× indicates a surge, 1× or more is at or above average, and below 0.5× is low." },
] as const;

export type SortColumn = Exclude<typeof columns[number], { static: true }>['key'] | 'dayChangePercent';
export type DynamicsSort = { column: SortColumn; direction: 'asc' | 'desc' };

export function isSortColumn(key: unknown): key is SortColumn {
  return key === 'dayChangePercent' || columns.some(col => !('static' in col) && col.key === key);
}

export const dynamicsPanel = 'bg-card-alt/60 backdrop-blur-md rounded-2xl border border-border-subtle overflow-hidden flex flex-col';
export const dynamicsColumnCount = columns.length;

export function DynamicsCells({ cells }: { cells: Record<typeof columns[number]['key'], ReactNode> }) {
  return columns.map(({ key }) => <Fragment key={key}>{cells[key]}</Fragment>);
}

type Props = {
  badge?: ReactNode;
  count?: number;
  limitHeight?: boolean;
} & ({ sort: DynamicsSort; onSort: (key: SortColumn) => void; children: ReactNode } |
     { sort?: never; onSort?: never; children?: never });

export function DynamicsFrame({ count, badge, sort, onSort, limitHeight, children }: Props) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-3 min-[360px]:px-[18px] py-3">
        <div className="flex items-center gap-2">
          <h3 className="live-section-title">Intraday Dynamics</h3>
          {count != null && (
            <span className="whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-subtle">
              {count}<span className="sr-only sm:not-sr-only"> {count === 1 ? 'stock' : 'stocks'}</span>
            </span>
          )}
        </div>
        {badge}
      </div>
      <div className={`overflow-x-auto relative scrollbar-thin scrollbar-thumb-accent scrollbar-track-transparent ${limitHeight ? 'max-h-[700px] overflow-y-auto' : ''}`}>
        <table className="w-full text-left border-collapse min-w-[820px]">
          <thead>
            <tr className="border-b border-border bg-inset text-[11px] font-semibold text-muted-foreground select-none">
              {columns.map(col => {
                const stock = col.key === 'symbol';
                const plain = 'static' in col;
                const active = sort?.column === col.key;
                const click = !plain && onSort ? () => onSort(col.key) : undefined;
                return (
                  <th key={col.key} style={{ minWidth: col.width }}
                    aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}
                    title={'hint' in col ? col.hint : undefined}
                    onClick={click}
                    className={`py-3 sticky top-0 bg-inset ${stock
                      ? 'px-4 left-0 z-40 border-r border-border text-left shadow-[2px_0_8px_color-mix(in_srgb,_var(--overlay)_40%,_transparent),inset_0_-1px_0_var(--border)]'
                      : 'px-3 z-30 shadow-[inset_0_-1px_0_var(--border)] ' + (plain ? 'text-center' : 'text-right')} ${click ? 'cursor-pointer hover:text-foreground transition-colors' : ''}`}>
                    {click ? (
                      <button type="button" className={`flex w-full items-center gap-1 ${stock ? '' : 'justify-end'}`}>
                        {col.label}
                        {col.key === 'rvol' && <Info size={12} aria-hidden />}
                        {active
                          ? <ArrowUp size={13} aria-hidden className={`alpha-sort text-gain ${sort.direction === 'desc' ? 'rotate-180' : ''}`} />
                          : <ChevronsUpDown size={12} aria-hidden className="opacity-70" />}
                      </button>
                    ) : col.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle text-xs">
            {sort ? children : Array.from({ length: 4 }, (_, i) => (
              <tr key={i} aria-hidden>
                {columns.map(col => (
                  <td key={col.key} className="h-16 px-3">
                    <Skeleton variant="text" width="70%" className={col.key === 'symbol' ? '' : 'ml-auto'} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function PendingDynamics() {
  return <div className={`${dynamicsPanel} min-h-[var(--slot-height)]`}><DynamicsFrame /></div>;
}
