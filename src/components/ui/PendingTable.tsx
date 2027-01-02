'use client';

import { useEffect, useRef, useState, Children, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { Bar } from './PageSkeleton';

// Count visible cells in the real header, including grouped and conditional columns.
function columns(children: ReactNode): string[] {
  return Children.toArray(children).flatMap((cell): string[] => {
    if (!isValidElement<{ children?: ReactNode; colSpan?: number; className?: string; align?: string }>(cell)) return [];
    if (cell.type === Fragment) return columns(cell.props.children);
    const hidden = cell.props.className?.includes('max-md:hidden!');
    const align = cell.props.align ?? 'left';
    const position = align === 'right' ? '[&>div]:ml-auto' : align === 'center' ? '[&>div]:mx-auto' : '';
    return Array(cell.props.colSpan ?? 1).fill(`${hidden ? 'max-md:hidden!' : ''} ${position}`);
  });
}

export function PendingTable({
  header,
  className = 'h-[var(--table-height)]',
  tableClassName = 'alpha-table min-w-max',
}: {
  header: ReactElement<{ children: ReactNode }>;
  className?: string;
  tableClassName?: string;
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
    // A density or font change can resize the row without resizing the viewport.
    const firstRow = target.querySelector('tbody tr');
    if (firstRow) observer.observe(firstRow);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={container} inert aria-hidden className={`glass-card overflow-hidden animate-pulse ${className}`}>
      <table className={tableClassName}>
        <thead>{header}</thead>
        <tbody>
          {Array.from({ length: rows }, (_, i) => (
            <tr key={i}>
              {cells.map((className, j) => (
                <td key={j} className={className}>
                  <Bar className="my-1 h-3 w-3/4" />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
