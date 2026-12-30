'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { getDatabaseData } from '@/app/actions/db';
import { ActionButton, Choice, Field } from '@/components/ui/Controls';
import { IconButton } from '@/components/ui/IconButton';
import { Notice } from '@/components/ui/Notice';
import TableSkeleton from '@/components/ui/TableSkeleton';
import { DatabaseLayout } from './DatabaseLayout';

type Row = Record<string, unknown>;
const display = (value: unknown) => (typeof value === 'object' ? JSON.stringify(value) : String(value));
const heading = (key: string) => key.charAt(0).toUpperCase() + key.slice(1);

function exportPage(model: string, keys: string[], rows: Row[]) {
  const quote = (value: unknown) => {
    const raw = value == null ? '' : display(value);
    const text = typeof value === 'string' && /^[\s]*[=+@-]|^[\t\r]/.test(raw) ? "'" + raw : raw;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const csv = [keys.map(heading), ...rows.map((row) => keys.map((key) => row[key]))]
    .map((line) => line.map(quote).join(','))
    .join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = model + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DatabaseViewer({ models }: { models: string[] }) {
  const [model, setModel] = useState(models[0] ?? '');
  const [search, setSearch] = useState('');
  const [params, setParams] = useState({ page: 0, size: 50, term: '' });
  const [sort, setSort] = useState<{ key: string; desc: boolean }>();
  const { page, size, term } = params;
  const pending = search !== term;
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setParams((prev) => ({ ...prev, page: 0, term: search })), 500);
    return () => clearTimeout(timer);
  }, [search, pending]);

  // Separate keys isolate late responses. Never persist raw database rows in the app cache.
  const query = useQuery({
    queryKey: ['database', model, page, size, term],
    queryFn: () => getDatabaseData(model, page + 1, size, term),
    enabled: Boolean(model) && !pending,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    meta: { persist: false },
  });
  const data = pending ? undefined : query.data;
  const total = data?.total ?? 0;
  const rows: Row[] = (data?.data ?? []).map((row: Row, index: number) => ({
    ...row,
    id: row.id === undefined ? 'row-' + index : row.id,
  }));
  const keys = Object.keys(rows[0] ?? {});
  if (sort)
    rows.sort((a, b) => {
      const x = a[sort.key],
        y = b[sort.key];
      const order =
        typeof x === 'number' && typeof y === 'number'
          ? x - y
          : display(x).localeCompare(display(y), 'en', { numeric: true });
      return sort.desc ? -order : order;
    });
  const disabled = model.endsWith('Snapshot');
  return (
    <DatabaseLayout
      controls={
        <>
          <Choice
            label="Table"
            value={model}
            onChange={(e) => {
              setModel(e.target.value);
              setSearch('');
              setParams({ page: 0, size, term: '' });
              setSort(undefined);
            }}
          >
            {models.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </Choice>
          <Field
            label={disabled ? 'Search unavailable' : 'Search table'}
            type="search"
            className="max-w-sm flex-[1_1_12rem]"
            disabled={disabled}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <ActionButton
            className="gap-2 border border-border"
            isDisabled={!rows.length}
            onPress={() => exportPage(model, keys, rows)}
          >
            <Download size={16} />
            CSV
          </ActionButton>
        </>
      }
    >
      {!pending && query.isError && (
        <Notice severity="error">
          Couldn’t load {model}. <ActionButton onPress={() => void query.refetch()}>Retry</ActionButton>
        </Notice>
      )}
      <div className="min-h-0 flex-1 overflow-auto" aria-busy={pending || query.isFetching}>
        {!data ? (
          pending || query.isPending ? (
            <TableSkeleton rows={Math.min(size, 14)} />
          ) : null
        ) : !rows.length ? (
          <p className="p-6 text-center text-muted-foreground">No matching records</p>
        ) : (
          <table className="alpha-table table-fixed">
            <thead>
              <tr>
                {keys.map((key) => {
                  const Icon = sort?.key !== key ? ArrowUpDown : sort.desc ? ArrowDown : ArrowUp;
                  return (
                    <th className="w-44" key={key}>
                      <button
                        className="flex items-center gap-1 break-all"
                        onClick={() =>
                          setSort(
                            sort?.key !== key ? { key, desc: false } : sort.desc ? undefined : { key, desc: true }
                          )
                        }
                      >
                        {heading(key)}
                        <Icon className="shrink-0" size={14} />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={String(row.id) + '-' + i}>
                  {keys.map((key) => (
                    <td className="truncate" key={key} title={display(row[key])}>
                      {row[key] == null ? <i className="text-dim">null</i> : display(row[key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-border p-2 text-xs">
        <Choice label="Rows" value={size} onChange={(e) => setParams({ page: 0, size: Number(e.target.value), term })}>
          {[20, 50, 100].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </Choice>
        <span>
          {total ? page * size + 1 : 0}–{Math.min(total, (page + 1) * size)} of {total}
        </span>
        <IconButton
          aria-label="Previous page"
          isDisabled={pending || !page}
          onPress={() => setParams({ ...params, page: page - 1 })}
        >
          <ChevronLeft />
        </IconButton>
        <IconButton
          aria-label="Next page"
          isDisabled={(page + 1) * size >= total}
          onPress={() => setParams({ ...params, page: page + 1 })}
        >
          <ChevronRight />
        </IconButton>
      </footer>
    </DatabaseLayout>
  );
}
