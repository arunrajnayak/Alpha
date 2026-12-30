import { Fragment, type ReactNode } from 'react';
import Skeleton from './Skeleton';

type Column = { key: string; width: number; label: string; hiddenOnMobile?: boolean };

// The visible columns drive both branches, including after reordering or filtering.
export function TableCells<const C extends readonly Column[]>({ columns, cells }: {
  columns: C;
  cells?: Record<C[number]['key'], ReactNode>;
}) {
  return columns.map(({ key, hiddenOnMobile }, index) => cells ? (
    <Fragment key={key}>{cells[key as C[number]['key']]}</Fragment>
  ) : (
    <td key={key} className={`h-[var(--row-height,4rem)] px-3 ${hiddenOnMobile ? 'hidden md:table-cell' : ''}`}>
      <Skeleton variant="text" width="70%" className={index === 0 ? '' : 'ml-auto'} />
    </td>
  ));
}

export function PendingRows({ columns, count = 4 }: { columns: readonly Column[]; count?: number }) {
  return Array.from({ length: count }, (_, i) => (
    <tr key={i} aria-hidden><TableCells columns={columns} /></tr>
  ));
}
