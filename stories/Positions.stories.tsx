import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { Virtuoso } from 'react-virtuoso';
import { CalendarDays } from 'lucide-react';
import { Dialog } from '@/components/ui/Dialog';
import { IconButton } from '@/components/ui/IconButton';
import { MarketDatePicker } from '@/components/ui/MarketDatePicker';
import AnimatedNumber from '@/components/ui/AnimatedNumber';
import { formatCurrency } from '@/lib/format';

const rows = Array.from({ length: 250 }, (_, index) => ({
  symbol: `DEMO${String(index + 1).padStart(3, '0')}`,
  cost: 100000 + index * 100,
}));

function Positions() {
  const [date, setDate] = useState('2024-02-29');
  const [draft, setDraft] = useState<string | null>(date);
  const [open, setOpen] = useState(false);
  const adjustment = date === '2024-02-29' ? 0 : 250;
  return (
    <section className="glass-card panel-body mx-auto max-w-md space-y-4">
      <header className="flex items-center justify-between">
        <h2 className="panel-title">Cost</h2>
        <div className="flex items-center gap-2 text-sm">
          <time dateTime={date}>{date.split('-').reverse().join('/')}</time>
          <IconButton aria-label="Change date" onPress={() => { setDraft(date); setOpen(true); }}>
            <CalendarDays size={18} />
          </IconButton>
        </div>
      </header>
      <strong className="text-2xl">
        <AnimatedNumber prefix="₹" value={rows.reduce((sum, row) => sum + row.cost + adjustment, 0)} />
      </strong>
      <Virtuoso style={{ height: 320 }} data={rows} computeItemKey={(_, row) => row.symbol}
        itemContent={(_, row) => (
          <div className="flex justify-between border-b border-border py-3 text-sm tabular-nums">
            <span>{row.symbol}</span>
            <span>{formatCurrency(row.cost + adjustment)}</span>
          </div>
        )}
      />
      <Dialog open={open} onOpenChange={setOpen} title="As of"
        footer={<button className="rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
          disabled={!draft} onClick={() => { if (draft) { setDate(draft); setOpen(false); } }}>Apply</button>}>
        <MarketDatePicker label="Trading date" value={draft} onChange={setDraft} />
      </Dialog>
    </section>
  );
}

const meta = { title: 'Alpha/Positions', component: Positions } satisfies Meta<typeof Positions>;
export default meta;
export const History: StoryObj<typeof meta> = {};
