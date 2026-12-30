import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Autocomplete, TextField } from '@mui/material';
import { searchStocks, type StockSearchResult } from '@/app/actions/stocks';

export default function StockSearch({ symbols, add }: { symbols: string[]; add: (item: StockSearchResult) => void }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const canSearch = query.trim().length >= 2;
  const results = useQuery({
    queryKey: ['rebalance', 'search', query, symbols],
    queryFn: async ({ signal }) => {
      await new Promise(resolve => setTimeout(resolve, 300));
      if (signal.aborted) return [];
      return searchStocks(query, symbols);
    },
    enabled: canSearch,
    retry: false,
  });
  return <Autocomplete size="small" className="rb-stock-search"
    open={open && canSearch} onOpen={() => setOpen(true)} onClose={() => setOpen(false)}
    forcePopupIcon={false}
    sx={{ width: '13.5rem', maxWidth: '100%' }}
    slotProps={{
      paper: {
        sx: {
          minWidth: '20rem',
          maxWidth: '24rem',
          mt: 0.5,
          backgroundColor: 'var(--card)',
          backgroundImage: 'none',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-control)',
          boxShadow: '0 12px 32px color-mix(in srgb, var(--overlay) 55%, transparent)',
        },
      },
      listbox: { className: "scroll-fade-y scroll-fade-[20px]", sx: { p: 0.5 } },
    }}
    value={null}
    options={results.data ?? []} loading={results.isFetching} inputValue={query}
    getOptionLabel={item => item.symbol} filterOptions={items => items}
    noOptionsText="No matching stocks"
    renderOption={(props, item) => {
      const { key, className, ...rest } = props;
      return <li key={key} {...rest} className={[className, 'rb-search-option'].filter(Boolean).join(' ')}>
        <span className="rb-search-option-top">
          <strong>{item.symbol}</strong>
          <small>{item.exchange}</small>
        </span>
        {item.name && <span className="rb-search-option-name">{item.name}</span>}
      </li>;
    }}
    onInputChange={(_, text) => setQuery(text)}
    onChange={(_, item) => { if (item) add(item); setQuery(''); setOpen(false); }}
    renderInput={params => <TextField {...params} placeholder="Add stock..."
      slotProps={{
        ...params.slotProps,
        htmlInput: { ...params.slotProps.htmlInput, 'aria-label': 'Add stock' },
      }} />} />;
}
