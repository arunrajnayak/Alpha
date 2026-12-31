'use client';

import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Spinner } from '@heroui/react';
import { getStockMarketDepthAction } from '@/app/actions/stocks';
import { formatCurrency, formatNumber } from '@/lib/format';

interface Props {
  symbol: string;
  onSelectPrice: (price: number) => void;
  onClose: () => void;
}

const price = (n: number) => (n > 0 ? formatCurrency(n, 2, 2) : '—');

export default function MarketDepthPanel({ symbol, onSelectPrice, onClose }: Props) {
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ['rebalance', 'depth', symbol],
    queryFn: async () => {
      const response = await getStockMarketDepthAction(symbol);
      if (!response.success) throw Error(response.error);
      return response.data;
    },
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: true,
  });

  return (
    <div className="flex flex-col gap-4">
      {isFetching && !data && (
        <div className="flex items-center justify-center py-6">
          <Spinner aria-label="Loading depth" size="md" />
        </div>
      )}
      {isError && (
        <Alert status="warning" className="rounded-lg border border-warning/30 bg-warning/10">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>Depth unavailable. Refresh to retry.</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      {data && (
        <div className="space-y-4 text-sm tabular-nums">
          <div className="flex flex-wrap gap-3">
            <strong>{price(data.lastPrice)}</strong>
            <span>Average {price(data.averagePrice)}</span>
            <span>Volume {formatNumber(data.volume)}</span>
          </div>
          <p className="text-xs text-muted-foreground">Choose a bid or ask to set your limit price.</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {(['buy', 'sell'] as const).map((side) => (
              <div key={side}>
                <div className="grid grid-cols-3 gap-1 text-xs text-muted-foreground">
                  <span>{side === 'buy' ? 'Bid' : 'Ask'}</span>
                  <span className="text-right">Quantity</span>
                  <span className="text-right">Orders</span>
                </div>
                {data.depth[side].slice(0, 5).map((entry, index) => (
                  <button
                    key={index}
                    type="button"
                    className="grid w-full grid-cols-3 gap-1 border-b border-border-subtle py-2 text-right hover:bg-glass-hover transition-colors"
                    disabled={!entry.price || isError || isFetching}
                    onClick={() => onSelectPrice(entry.price)}
                  >
                    <b className={side === 'buy' ? 'text-left text-gain' : 'text-left text-loss'}>
                      {price(entry.price)}
                    </b>
                    <span>{formatNumber(entry.quantity)}</span>
                    <span>{formatNumber(entry.orders)}</span>
                  </button>
                ))}
                <p className="pt-2 text-xs">
                  Total {formatNumber(side === 'buy' ? data.totalBuyQuantity : data.totalSellQuantity)}
                </p>
              </div>
            ))}
          </div>
          <p>
            Circuits {price(data.lowerCircuitLimit)} – {price(data.upperCircuitLimit)}
          </p>
        </div>
      )}
      <div className="flex justify-end gap-2 pt-3 border-t border-border">
        <Button size="sm" variant="secondary" onPress={() => void refetch()} isDisabled={isFetching}>
          Refresh depth
        </Button>
        <Button size="sm" variant="ghost" onPress={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}
