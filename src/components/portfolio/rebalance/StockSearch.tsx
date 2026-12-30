import { SearchSelect } from '@/components/ui/SearchSelect';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { searchStocks, type StockSearchResult } from '@/app/actions/stocks';

export default function StockSearch({ symbols, add }: { symbols: string[]; add: (item: StockSearchResult) => void }) {
  const [query, setQuery] = useState('');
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
  return (
    <SearchSelect label="Add stock" query={query} onQuery={setQuery} onSelect={add}
      items={canSearch ? results.data ?? [] : []}
      describe={item => <span className="rb-search-option">
        <span className="rb-search-option-top"><strong>{item.symbol}</strong><small>{item.exchange}</small></span>
        {item.name && <span className="rb-search-option-name">{item.name}</span>}
      </span>}
      empty={!canSearch ? 'Enter at least two characters' : results.isFetching ? 'Searching…'
        : results.isError ? 'Search unavailable' : 'No matching stocks'} />
  );
}
