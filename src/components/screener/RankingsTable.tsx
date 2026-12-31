import type { ReactNode } from 'react';
import { PendingRows } from '@/components/ui/TableCells';

export const columns = [
  { key: 'rank', label: '#', width: 46, desktop: '6%' },
  { key: 'rankChange', label: 'Δ', width: 38, desktop: '4%' },
  { key: 'symbol', label: 'Stock', width: 0, desktop: 'auto' },
  { key: 'score', label: 'Score', width: 64, desktop: '7%' },
  { key: 'trend', hiddenOnMobile: true, label: 'Trend', width: 0, desktop: '8rem' },
  { key: 'top50Days', label: 'Top 50', width: 80, desktop: '8%' },
  { key: 'mcap', label: 'MCap', width: 128, desktop: '10%' },
  { key: 'beta', label: 'Beta', width: 70, desktop: '6%' },
  { key: 'dma', label: 'DMA', width: 110, desktop: '9%' },
  { key: 'ath', label: 'ATH', width: 110, desktop: '9%' },
  { key: 'dd', label: 'DD', width: 84, desktop: '7%' },
] as const;

const mobile = columns.filter((column) => !('hiddenOnMobile' in column && column.hiddenOnMobile));
const extraWidth = mobile.slice(4).reduce((sum, column) => sum + column.width, 0);
const descriptions: Partial<Record<(typeof columns)[number]['key'], string>> = {
  top50Days: 'Days in Top 50 over the last 50 trading days',
  mcap: 'Market capitalization in ₹ crore',
  dma: '10 / 20 / 50 / 100 / 200 DMA',
  ath: 'Away from ATH: 10/15/20/25/30%',
};

export function RankingsTable({
  children,
  field,
  direction,
  onSort,
  busy,
}: {
  children?: ReactNode;
  field?: string;
  direction?: 'asc' | 'desc';
  onSort?: (key: string) => void;
  busy?: boolean;
}) {
  return (
    <table
      aria-busy={busy}
      className="table-fixed text-sm w-[calc(100%+var(--extra))] md:w-full md:min-w-[1000px]"
      style={{ '--extra': extraWidth + 'px' } as React.CSSProperties}
    >
      <colgroup className="md:hidden">
        {mobile.map((c) => (
          <col key={c.key} style={{ width: c.width || undefined }} />
        ))}
      </colgroup>
      <colgroup className="hidden md:table-column-group">
        {columns.map((c) => (
          <col key={c.key} style={{ width: c.desktop }} />
        ))}
      </colgroup>
      <thead className="sticky top-0 z-10 bg-card-alt border-b border-muted/60">
        <tr>
          {columns.map(({ key, label }) => {
            const sortable = onSort && !['trend', 'dma', 'ath'].includes(key);
            return (
              <th
                key={key}
                title={descriptions[key]}
                className={`px-1 xl:px-3 py-3 md:py-4 text-[11px] md:text-xs xl:text-sm font-bold text-subtle uppercase tracking-wider select-none
                ${key === 'rank' ? 'pl-3 md:pl-5' : key === 'trend' ? 'hidden md:table-cell' : ''}
                ${sortable ? 'cursor-pointer hover:text-foreground transition-colors' : ''}`}
                onClick={sortable ? () => onSort(key) : undefined}
              >
                <span
                  className={`flex items-center gap-0.5 ${key === 'rank' || key === 'symbol' ? '' : 'justify-center'}`}
                >
                  {label}
                  {field === key && <span className="text-gain ml-0.5">{direction === 'asc' ? '↑' : '↓'}</span>}
                </span>
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody className="divide-y divide-muted/30">{children ?? <PendingRows columns={columns} count={16} />}</tbody>
    </table>
  );
}
