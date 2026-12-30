import { useState } from 'react';
import type { Meta } from '@storybook/nextjs-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DatabaseViewer from '@/app/db/DatabaseViewer';
import TradeDialog from '@/components/trades/TradeDialog';
import UploadPreviewModal from '@/components/trades/UploadPreviewModal';
import { type ParsedTrade } from '@/lib/tradeValidation';

export default { title: 'Alpha/Operations' } satisfies Meta;
export function Database() {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <DatabaseViewer models={['Transaction', 'DailyPortfolioSnapshot']} />
    </QueryClientProvider>
  );
}
const trade = {
  id: 1,
  date: new Date('2025-03-03T00:00:00Z'),
  symbol: 'DEMO',
  quantity: 10,
  price: 100,
  type: 'BUY' as const,
};
export function Edit() {
  const [open, setOpen] = useState(true);
  const [saved, setSaved] = useState('');
  const [fail, setFail] = useState(true);
  return (
    <>
      <TradeDialog
        isOpen={open}
        onClose={() => setOpen(false)}
        initialData={trade}
        onSubmit={async (data) => {
          if (fail) {
            setFail(false);
            throw new Error('Offline');
          }
          setSaved(data.date.toISOString() + ' ' + data.quantity);
        }}
      />
      <output>{saved}</output>
    </>
  );
}
const trades: ParsedTrade[] = ['DEMO', 'EXAMPLE'].map((symbol) => ({
  ...trade,
  date: trade.date.toISOString(),
  symbol,
  orderId: symbol,
}));
export function Preview() {
  const [result, setResult] = useState('');
  return (
    <>
      <UploadPreviewModal
        isOpen={!result}
        onClose={() => setResult('cancel')}
        trades={trades}
        onConfirm={(items) => setResult(String(items.length))}
      />
      <output>{result}</output>
    </>
  );
}

export function PartialFill() {
  const [result, setResult] = useState('');
  return (
    <>
      <UploadPreviewModal
        isOpen={!result}
        onClose={() => setResult('cancel')}
        trades={[trades[0], { ...trades[0], quantity: 5, price: 160, orderId: 'second' }]}
        onConfirm={(items) => setResult(items.map((item) => item.orderId).join(','))}
      />
      <output>{result}</output>
    </>
  );
}
