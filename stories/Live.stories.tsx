import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import LiveHeader from '@/components/live/LiveHeader';
import LiveLayout, { MetricSlots } from '@/components/live/LiveLayout';
import LiveValue from '@/components/live/LiveValue';
import { SegmentedControl, ToggleButton } from '@/components/ui/SegmentedControl';

const meta = { title: 'Alpha/Live', component: LiveLayout } satisfies Meta<typeof LiveLayout>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Pending: Story = {};

function Pilot({ snapshot = false }: { snapshot?: boolean }) {
  const [range, setRange] = useState('Daily');
  const [refreshing, setRefreshing] = useState(false);
  const [capture, setCapture] = useState(snapshot);
  const profit = range === 'Daily' ? 1234567 : range === 'Weekly' ? -98765 : 0;
  const metric = (title: string, value: number, format: 'pnl' | 'equity' | 'percent' | 'change') => (
    <div className="glass-card flex flex-col justify-center gap-1 p-2">
      <p className="text-xs text-muted-foreground">{title}</p>
      <strong><LiveValue format={format} value={value} downloading={capture} /></strong>
    </div>
  );
  return (
    <LiveLayout sections={{
      header: <LiveHeader marketOpen lastRefreshed={null} loading={refreshing} downloading={capture}
        onRefresh={() => setRefreshing(true)} onDownloadSnapshot={() => setCapture(true)} itemVariants={{}} />,
      stats: <div className="live-metrics"><MetricSlots cards={{
        pnl: metric('P&L', profit, 'pnl'),
        market: metric('Equity', 12345678, 'equity'),
        breadth: metric('Return', -1.25, 'percent'),
        caps: metric('Change', 0.75, 'change'),
      }} /></div>,
      intraday: null, heatmap: null, dynamics: null,
      rankings: <div><SegmentedControl aria-label="Period" value={range} onValueChange={setRange}>
        {['Daily', 'Weekly', 'Monthly'].map(key => <ToggleButton key={key} value={key}>{key}</ToggleButton>)}
      </SegmentedControl></div>,
    }} />
  );
}

export const Controls: Story = { render: () => <Pilot /> };
export const Snapshot: Story = { render: () => <Pilot snapshot /> };
