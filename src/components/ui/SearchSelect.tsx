'use client';

import { ComboBox } from '@heroui/react/combo-box';
import { ListBox } from '@heroui/react/list-box';
import { TextInput } from './Controls';

export function SearchSelect<T extends { symbol: string }>({
  items,
  label,
  query,
  onQuery,
  onSelect,
  empty,
  describe,
}: {
  items: T[];
  label: string;
  query: string;
  onQuery: (query: string) => void;
  onSelect: (item: T) => void;
  empty: string;
  describe: (item: T) => React.ReactNode;
}) {
  return (
    <ComboBox
      aria-label={label}
      className="w-60 max-w-full"
      items={items}
      allowsEmptyCollection
      inputValue={query}
      onInputChange={onQuery}
      value={null}
      onChange={(key) => {
        const item = items.find((item) => item.symbol === key);
        if (item) {
          onSelect(item);
          onQuery('');
        }
      }}
    >
      <ComboBox.InputGroup>
        <TextInput className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm" placeholder={label} />
      </ComboBox.InputGroup>
      <ComboBox.Popover className="z-[1301] max-h-64 w-[var(--trigger-width)] overflow-auto rounded-lg border border-border bg-card p-1 text-sm shadow-lg">
        <ListBox renderEmptyState={() => <div className="p-2 text-muted-foreground">{empty}</div>}>
          {(item: T) => (
            <ListBox.Item
              id={item.symbol}
              textValue={item.symbol}
              className="cursor-pointer rounded-md p-2 data-[focused]:bg-glass-hover"
            >
              {describe(item)}
            </ListBox.Item>
          )}
        </ListBox>
      </ComboBox.Popover>
    </ComboBox>
  );
}
