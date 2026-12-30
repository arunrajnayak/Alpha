import { Children, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { Bar } from './PageSkeleton';

// Count visible cells in the real header, including grouped and conditional columns.
function columns(children: ReactNode): number {
  return Children.toArray(children).reduce<number>((sum, cell) => {
    if (!isValidElement<{ children?: ReactNode; colSpan?: number }>(cell)) return sum;
    return sum + (cell.type === Fragment ? columns(cell.props.children) : (cell.props.colSpan ?? 1));
  }, 0);
}

export function PendingTable({
  header,
  className = 'h-[var(--table-height)]',
}: {
  header: ReactElement<{ children: ReactNode }>;
  className?: string;
}) {
  const count = columns(header.props.children);
  return (
    <div inert aria-hidden className={`glass-card overflow-hidden motion-safe:animate-pulse ${className}`}>
      <table className="alpha-table min-w-max">
        <thead>{header}</thead>
        <tbody>
          {Array.from({ length: 20 }, (_, i) => (
            <tr key={i}>
              {Array.from({ length: count }, (_, j) => (
                <td key={j}>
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
