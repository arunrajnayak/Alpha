'use client';

import { useState } from 'react';
import Link from 'next/link';

type Cell = string | number | null;
export default function PrivacyTable({ columns, rows, symbolColumn = -1 }: {
  columns: string[]; rows: Cell[][]; symbolColumn?: number;
}) {
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(50);
  const [sort, setSort] = useState({ index: -1, direction: 1 });
  const filtered = rows.filter(row => row.join(' ').toLowerCase().includes(search.toLowerCase()));
  if (sort.index >= 0) filtered.sort((a,b) => {
    const x = a[sort.index], y = b[sort.index];
    return sort.direction * (typeof x === 'number' && typeof y === 'number' ? x-y
      : String(x).localeCompare(String(y), 'en', { numeric: true }));
  });
  return <section className="glass-card panel-body">
    <input type="search" placeholder="Filter rows" aria-label="Filter rows" value={search}
      onChange={e => setSearch(e.target.value)} className="rounded-lg bg-card-alt border border-border-subtle px-3 py-2 mb-3 text-sm" />
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm tabular-nums whitespace-nowrap">
        <thead className="text-subtle"><tr>{columns.map((label,index) =>
          <th key={label} className="p-3"><button onClick={() => setSort({ index, direction: index === sort.index ? -sort.direction : 1 })}>
            {label} {sort.index === index && (sort.direction === 1 ? '↑' : '↓')}
          </button></th>)}</tr></thead>
        <tbody>{filtered.slice(0,limit).map((row,i) => <tr key={i} className="border-t border-border-subtle">
          {row.map((cell,j) => <td className="p-3" key={j}>
            {j === symbolColumn ? <Link prefetch={false} href={'/stock/'+encodeURIComponent(String(cell))}
              className="font-semibold text-brand-highlight-text">{cell}</Link>
              : typeof cell === 'number' && columns[j].endsWith('%')
                ? <span className={cell < 0 ? 'text-loss' : 'text-gain'}>{cell.toFixed(2)}%</span>
                : cell ?? '—'}
          </td>)}
        </tr>)}</tbody>
      </table>
    </div>
    {!filtered.length && <p className="p-3 text-sm text-subtle">No matching data</p>}
    {filtered.length > limit && <button className="mt-4 text-sm text-brand-highlight-text" onClick={() => setLimit(limit+100)}>Show more</button>}
  </section>;
}
