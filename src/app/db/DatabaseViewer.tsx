'use client';

import { DatabaseToolbar } from './DatabaseLayout';
import { useEffect, useState } from 'react';
import TableSkeleton from '@/components/ui/TableSkeleton';
import { RevealCard } from '@/components/ui/MotionPrimitives';
import { getDatabaseData } from '@/app/actions/db';

type Row = Record<string, unknown>;
type Query = { model: string; search: string; page: number; size: number };
type Result = { query: Query; rows: Row[]; total: number; failed?: boolean };

function format(value: unknown): string {
  if (value == null) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function csvCell(value: unknown) {
  const text = format(value);
  // Prevent spreadsheet programs from evaluating untrusted text as formulas.
  const safe = typeof value === 'string' && /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function exportPage(query: Query, columns: string[], rows: Row[]) {
  const records = [columns, ...rows.map(row => columns.map(key => row[key]))];
  const csv = records.map(record => record.map(csvCell).join(',')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  link.download = `${query.model}-page-${query.page}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const field = 'alpha-field min-w-0 bg-card border border-border px-3 text-sm';
const action = 'alpha-action bg-muted border border-border px-3 text-sm hover:bg-accent disabled:opacity-40';

export default function DatabaseViewer({ models }: { models: string[] }) {
  const [query, setQuery] = useState<Query>({ model: models[0], page: 1, size: 50, search: '' });
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<Result>();
  const [sort, setSort] = useState<{ key: string; descending: boolean }>();
  const { model, page, size } = query;

  useEffect(() => {
    if (search === query.search) return;
    const timer = setTimeout(() => setQuery(prev => ({ ...prev, search, page: 1 })), 500);
    return () => clearTimeout(timer);
  }, [search, query.search]);

  useEffect(() => {
    let active = true;
    getDatabaseData(query.model, query.page, query.size, query.search).then(
      ({ data, total }) => {
        if (active) setResult({ query, rows: data, total });
      },
      () => {
        if (active) setResult({ query, rows: [], total: 0, failed: true });
      },
    );
    return () => { active = false; };
  }, [query]);

  // Only show or export rows belonging to the active request.
  const current = result?.query === query ? result : undefined;
  const rows = current?.rows ?? [];
  const columns = Object.keys(rows[0] ?? {});
  const ordered = sort ? [...rows].sort((a, b) => {
    const left = a[sort.key], right = b[sort.key];
    const order = typeof left === 'number' && typeof right === 'number'
      ? left - right
      : format(left).localeCompare(format(right), undefined, { numeric: true });
    return sort.descending ? -order : order;
  }) : rows;
  const snapshot = model.endsWith('Snapshot');
  const pages = Math.max(1, Math.ceil((current?.total ?? 0) / size));

  return (
    <RevealCard immediate className="glass-card min-w-0 overflow-hidden">
      <DatabaseToolbar>
        <select aria-label="Select table" className={field} value={model} onChange={event => {
          setSearch('');
          setSort(undefined);
          setQuery({ ...query, model: event.target.value, search: '', page: 1 });
        }}>
          {models.map(name => <option key={name}>{name}</option>)}
        </select>
        <input type="search" aria-label="Search table" className={field}
          placeholder={snapshot ? 'Search unavailable' : 'Search table'} disabled={snapshot}
          value={search} onChange={event => setSearch(event.target.value)} />
        <button className={action} disabled={!rows.length || search !== query.search}
          onClick={() => exportPage(query, columns, ordered)}>Export page CSV</button>
      </DatabaseToolbar>

      {!current ? (
        <div role="status" aria-label="Loading records">
          <TableSkeleton className="h-[min(65dvh,700px)]" rows={14} />
        </div>
      ) : !rows.length ? (
        <div role="status" className="py-16 text-center text-sm text-muted-foreground">
          {current.failed ? (
            <button className={action} onClick={() => setQuery({ ...query })}>Load failed · Retry</button>
          ) : query.search ? 'No matching rows' : 'Empty table'}
        </div>
      ) : (
        <div key={page} className="max-h-[min(65dvh,700px)] overflow-auto scroll-fade-b scroll-fade-[20px] border-y border-border">
          <table className="w-full text-left text-xs md:text-sm">
            <thead className="sticky top-0 bg-card">
              <tr>{columns.map(key => (
                <th key={key} className="whitespace-nowrap">
                  <button className="w-full px-2 py-1.5 max-md:min-h-11 md:px-3 md:py-3 text-left" title="Sort this page"
                    onClick={() => setSort(sort?.key !== key ? { key, descending: false }
                      : sort.descending ? undefined : { key, descending: true })}>
                    {key}{sort?.key === key && (sort.descending ? ' ↓' : ' ↑')}
                  </button>
                </th>
              ))}</tr>
            </thead>
            <tbody>{ordered.map((row, index) => (
              <tr key={index} className="border-t border-border hover:bg-muted">
                {columns.map(key => (
                  <td key={key} className="max-w-96 px-2 py-1.5 md:px-3 md:py-2 align-top whitespace-pre-wrap wrap-anywhere">
                    {row[key] == null ? <i className="text-dim">null</i> : format(row[key])}
                  </td>
                ))}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 p-2 md:gap-2 md:p-3 text-sm">
        <select className={field} aria-label="Rows per page" value={size}
          onChange={event => setQuery({ ...query, size: Number(event.target.value), page: 1 })}>
          {[20, 50, 100].map(n => <option key={n} value={n}>{n} rows</option>)}
        </select>
        <span className="mr-auto text-muted-foreground">
          {current && !current.failed && `${current.total.toLocaleString()} rows · Page ${page} of ${pages}`}
        </span>
        <button className={action} disabled={page <= 1}
          onClick={() => setQuery({ ...query, page: page - 1 })}>Previous</button>
        <button className={action} disabled={page >= pages}
          onClick={() => setQuery({ ...query, page: page + 1 })}>Next</button>
      </div>
    </RevealCard>
  );
}
