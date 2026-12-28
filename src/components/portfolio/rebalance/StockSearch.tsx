import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Autocomplete, TextField } from '@mui/material';
import { searchStocks, type StockSearchResult } from '@/app/actions/stocks';

export default function StockSearch({ symbols, add }: { symbols: string[]; add: (item: StockSearchResult) => void }) {
  const [query, setQuery] = useState('');
  const results = useQuery({
    queryKey: ['rebalance', 'search', query, symbols],
    queryFn: async ({ signal }) => {
      await new Promise(resolve => setTimeout(resolve, 300));
      if (signal.aborted) return [];
      return searchStocks(query, symbols);
    },
    enabled: query.trim().length >= 2,
    retry: false,
  });
  return <Autocomplete size="small" sx={{ width: '15rem', maxWidth: '100%' }} value={null}
    options={results.data ?? []} loading={results.isFetching} inputValue={query}
    getOptionLabel={item => item.symbol} filterOptions={items => items}
    noOptionsText={query.length < 2 ? 'Enter at least two characters' : 'No matching stocks'}
    renderOption={(props, item) => {
      const { key, ...rest } = props;
      return <li key={key} {...rest}>{item.symbol} · {item.name || item.exchange}</li>;
    }}
    onInputChange={(_, text) => setQuery(text)}
    onChange={(_, item) => { if (item) add(item); setQuery(''); }}
    renderInput={params => <TextField {...params} label="Add stock" />} />;
}
