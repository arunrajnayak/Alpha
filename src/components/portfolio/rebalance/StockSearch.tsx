import { SearchSelect } from '@/components/ui/SearchSelect';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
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
  return (
    <SearchSelect label="Add stock" query={query} onQuery={setQuery} onSelect={add}
      items={query.trim().length >= 2 ? results.data ?? [] : []}
      describe={item => item.symbol + ' · ' + (item.name || item.exchange)}
      empty={query.trim().length < 2 ? 'Enter at least two characters' : results.isFetching ? 'Searching…'
        : results.isError ? 'Search unavailable' : 'No matching stocks'} />
  );
}
