'use client';

import { LoaderCircle } from 'lucide-react';
import { Dialog } from '@/components/ui/Dialog';
import { Notice } from '@/components/ui/Notice';
import { ActionButton } from '@/components/ui/Controls';
import { useQuery } from '@tanstack/react-query';
import { getStockMarketDepthAction } from '@/app/actions/stocks';
import { formatCurrency, formatNumber } from '@/lib/format';

interface Props {
  symbol: string;
  onSelectPrice: (price: number) => void;
  onClose: () => void;
}

const price = (n: number) => n > 0 ? formatCurrency(n, 2, 2) : '—';

export default function MarketDepthPanel({ symbol, onSelectPrice, onClose }: Props) {
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ['rebalance', 'depth', symbol],
    queryFn: async () => {
      const response = await getStockMarketDepthAction(symbol);
      if (!response.success) throw Error(response.error);
      return response.data;
    },
    retry: false, gcTime: 0, refetchOnWindowFocus: true,
  });
  return (
    <Dialog open title={symbol + ' · Market depth'} size="medium" onOpenChange={next => { if (!next) onClose(); }}
      footer={<ActionButton onPress={() => void refetch()} isDisabled={isFetching}>Refresh depth</ActionButton>}>
      {isFetching && !data && <LoaderCircle className="animate-spin" aria-label="Loading depth" size={24} />}
      {isError && <Notice severity="warning">Depth unavailable. Refresh to retry.</Notice>}
      {data && <div className="space-y-4 text-sm tabular-nums">
        <div className="flex flex-wrap gap-3">
          <strong>{price(data.lastPrice)}</strong><span>Average {price(data.averagePrice)}</span>
          <span>Volume {formatNumber(data.volume)}</span>
        </div>
        <p className="text-xs text-muted-foreground">Choose a bid or ask to set your limit price.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {(['buy', 'sell'] as const).map(side => <div key={side}>
            <div className="grid grid-cols-3 gap-1 text-xs text-muted-foreground">
              <span>{side === 'buy' ? 'Bid' : 'Ask'}</span><span className="text-right">Quantity</span><span className="text-right">Orders</span>
            </div>
            {data.depth[side].slice(0, 5).map((entry, index) =>
              <button key={index} className="grid w-full grid-cols-3 gap-1 border-b border-border-subtle py-2 text-right hover:bg-glass-hover"
                disabled={!entry.price || isError || isFetching} onClick={() => onSelectPrice(entry.price)}>
                <b className={side === 'buy' ? 'text-left text-gain' : 'text-left text-loss'}>{price(entry.price)}</b>
                <span>{formatNumber(entry.quantity)}</span><span>{formatNumber(entry.orders)}</span>
              </button>)}
            <p className="pt-2 text-xs">Total {formatNumber(side === 'buy' ? data.totalBuyQuantity : data.totalSellQuantity)}</p>
          </div>)}
        </div>
        <p>Circuits {price(data.lowerCircuitLimit)} – {price(data.upperCircuitLimit)}</p>
      </div>}
    </Dialog>
  );
}
