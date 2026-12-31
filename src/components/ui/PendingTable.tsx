'use client';

import TableHead from '@mui/material/TableHead';
import { useEffect, useRef, useState, Children, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { Bar } from './PageSkeleton';

// Count visible cells in the real header, including grouped and conditional columns.
function columns(children: ReactNode): string[] {
  return Children.toArray(children).flatMap((cell): string[] => {
    if (!isValidElement<{ children?: ReactNode; colSpan?: number; className?: string }>(cell)) return [];
    if (cell.type === Fragment) return columns(cell.props.children);
    const hidden = cell.props.className?.includes('hidden md:table-cell');
    return Array(cell.props.colSpan ?? 1).fill(hidden ? 'hidden md:table-cell' : '');
  });
}

export function PendingTable({
  header,
  className = 'h-[var(--table-height)]',
}: {
  header: ReactElement<{ children: ReactNode }>;
  className?: string;
}) {
  const cells = columns(header.props.children);
  const container = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState(12);
  useEffect(() => {
    const target = container.current;
    if (!target) return;
    const observer = new ResizeObserver(() => {
      const row = target.querySelector('tbody tr')?.getBoundingClientRect().height || 44;
      setRows(Math.max(1, Math.min(60, Math.ceil(target.clientHeight / row))));
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={container} inert aria-hidden className={`glass-card overflow-hidden animate-pulse ${className}`}>
      <table className="alpha-table min-w-max">
        <TableHead>{header}</TableHead>
        <tbody>
          {Array.from({ length: rows }, (_, i) => (
            <tr key={i}>
              {cells.map((className, j) => (
                <td key={j} className={className}>
                  <Bar className="my-1 h-3 min-w-10 w-3/4" />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
