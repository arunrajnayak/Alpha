import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ComboBox, Input, ListBox, Spinner } from '@heroui/react';
import { searchStocks, type StockSearchResult } from '@/app/actions/stocks';

export default function StockSearch({
  symbols,
  add,
}: {
  symbols: string[];
  add: (item: StockSearchResult) => void;
}) {
  const [query, setQuery] = useState('');
  const canSearch = query.trim().length >= 2;
  const results = useQuery({
    queryKey: ['rebalance', 'search', query, symbols],
    queryFn: async ({ signal }) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      if (signal.aborted) return [];
      return searchStocks(query, symbols);
    },
    enabled: canSearch,
    retry: false,
  });
  const items = results.data ?? [];

  return (
    <ComboBox
      aria-label="Add stock"
      className="rb-stock-search w-[13.5rem] max-w-full"
      inputValue={query}
      onInputChange={setQuery}
      allowsEmptyCollection
      menuTrigger="input"
      selectedKey={null}
      onSelectionChange={(key) => {
        if (!key) return;
        const found = items.find((item) => item.symbol === String(key));
        if (found) add(found);
        setQuery('');
      }}
      items={items}
    >
      <ComboBox.InputGroup className="min-h-[var(--compact-height)] rounded-[var(--radius-control)] bg-glass-fill border border-input hover:border-ring/60">
        <Input placeholder="Add stock..." aria-label="Add stock" className="text-[0.8125rem] px-2 py-1 text-foreground" />
        {results.isFetching && (
          <span className="pr-2 inline-flex items-center">
            <Spinner size="sm" className="text-muted-foreground" />
          </span>
        )}
      </ComboBox.InputGroup>
      {canSearch && (
        <ComboBox.Popover className="alpha-popover min-w-[20rem] max-w-[24rem] mt-1 p-1">
          <ListBox
            className="scroll-fade-y scroll-fade-[20px] max-h-72 overflow-y-auto"
            renderEmptyState={() => (
              <div className="px-3 py-2 text-xs text-muted-foreground">
                {results.isFetching ? 'Searching…' : 'No matching stocks'}
              </div>
            )}
          >
            {(item: StockSearchResult) => (
              <ListBox.Item
                key={item.symbol}
                id={item.symbol}
                textValue={item.symbol}
                className="rb-search-option cursor-pointer"
              >
                <span className="rb-search-option-top">
                  <strong>{item.symbol}</strong>
                  <small>{item.exchange}</small>
                </span>
                {item.name && <span className="rb-search-option-name">{item.name}</span>}
              </ListBox.Item>
            )}
          </ListBox>
        </ComboBox.Popover>
      )}
    </ComboBox>
  );
}
