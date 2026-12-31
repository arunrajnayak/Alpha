import { Crosshair } from 'lucide-react';
import ToolButton from './ToolButton';
import { useState } from 'react';
import { Alert, Button, Checkbox, Label } from '@heroui/react';
import { useLiveData } from '@/context/LiveDataContext';
import type { BrokerCashMetrics, RebalanceOrderItem, RebalancePreflightSummary } from '@/lib/types';
import { money } from '@/lib/rebalance';
import { chunkOrders, KITE_BASKET_ACTION_URL, toKitePublisherOrders } from '@/lib/kite-basket';
import type { RebalanceState } from '@/lib/rebalance';
import type { useRebalancePrices } from './useRebalanceData';
import PositionTable, { rupees, type Sort } from './PositionTable';

interface Props {
  orders: RebalanceOrderItem[];
  removed: RebalanceOrderItem[];
  projected: RebalanceState;
  quotes: ReturnType<typeof useRebalancePrices>['quotes'];
  onChange: (order: RebalanceOrderItem, patch: Partial<RebalanceOrderItem> | null) => void;
  onRestore: (order: RebalanceOrderItem) => void;
  onResetPrices: () => void;
  sort: Sort;
  funds?: BrokerCashMetrics;
  check?: RebalancePreflightSummary;
  pending: boolean;
  shortage: number;
  discrepancies: string[];
  blocked: boolean;
  launched: string[];
  onLaunch: (id: string) => void;
}

export default function RebalanceRefineStep({
  orders, removed, projected, quotes, onChange, onRestore, onResetPrices, sort, funds, check, pending,
  shortage, discrepancies, blocked, launched, onLaunch,
}: Props) {
  const { privacyMode } = useLiveData();
  const [sellSort, setSellSort] = useState(sort);
  const [buySort, setBuySort] = useState(sort);
  const [ack, setAck] = useState('');
  const [reopen, setReopen] = useState('');
  const required = check?.requiredMargin;
  const marginGap = funds && required != null ? Math.max(0, money(required - funds.availableCash)) : null;
  const warning = shortage > 0 || marginGap === null || marginGap > 0 || discrepancies.length > 0;
  const signature = JSON.stringify([orders, shortage, marginGap, discrepancies]);
  const confirmed = signature === ack;
  const display = (n: number) => privacyMode ? '••••' : rupees(n);

  return <>
    <section className="rb-checks">
      <div className="page-toolbar">
        <div className="rb-controls text-sm">
          <span className="rb-caption">NSE · CNC · Limit</span>
          <span>Margin <b>{required != null ? display(required) : 'Unverified'}</b></span>
          <span className={marginGap === 0 ? 'text-gain' : 'text-warning-text'}>
          {pending ? 'Checking…' : marginGap === null ? '' :
              marginGap > 0 ? 'Short ' + display(marginGap) : 'Covered'}
          </span>
          {check && !check.kiteApiKey && <span className="text-warning-text">Kite API key unavailable</span>}
        </div>
        <ToolButton icon={Crosshair} label="Reset all limits to LTP" disabled={!orders.length} onClick={onResetPrices} />
      </div>
      {discrepancies.length > 0 && (
        <Alert status="warning" className="rounded-xl border border-warning/30 bg-warning/10">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>Check demat discrepancies for {discrepancies.join(', ')}.</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
    </section>
    {removed.length > 0 && (
      <div className="rb-controls">
        Removed orders
        {removed.map(o => (
          <Button key={o.symbol} size="sm" variant="ghost" onPress={() => onRestore(o)}>
            Restore {o.symbol}
          </Button>
        ))}
      </div>
    )}
    {(['SELL', 'BUY'] as const).map(side => {
      const selling = side === 'SELL';
      const group = orders.filter(o => o.transactionType === side);
      const symbols = new Set(group.map(o => o.symbol));
      // Keep the broker sequence independent of display sorting or changing market weights.
      const verified = check?.orders.filter(o => o.transactionType === side)
        .sort((a, b) => a.symbol.localeCompare(b.symbol)) ?? [];
      const chunks = chunkOrders(verified);
      if (!group.length) return null;
      return <section key={side} className="glass-card rb-section">
        <div className="page-toolbar">
          <h2 className="panel-title"><span className={selling ? 'text-loss' : 'text-gain'}>{selling ? 'Sell' : 'Buy'}</span> <span className="rb-count">{group.length}</span></h2>

        </div>
        <PositionTable rows={projected.holdings.filter(h => symbols.has(h.symbol))} orders={group}
          quotes={quotes} sort={selling ? sellSort : buySort} onSort={selling ? setSellSort : setBuySort} onOrder={onChange} />
        {!selling && warning && (
          <Checkbox
            isSelected={confirmed}
            onChange={checked => setAck(checked ? signature : '')}
            className="items-center"
          >
            <Checkbox.Content className="inline-flex items-center gap-2 cursor-pointer">
              <Checkbox.Control>
                <Checkbox.Indicator />
              </Checkbox.Control>
              <Label className="text-sm text-foreground cursor-pointer">
                I’ll verify funds in Kite before buying.
              </Label>
            </Checkbox.Content>
          </Checkbox>
        )}
        {selling && <p className="text-xs text-muted-foreground">Execute sells in Kite before buying.</p>}
        <div className="rb-controls rb-baskets">
          {chunks.map((chunk, index) => {
            const payload = JSON.stringify(toKitePublisherOrders(chunk));
            const opened = launched.includes(payload);
            const disabled = !check?.kiteApiKey || pending || blocked || (!selling && warning && !confirmed);
            return <form key={payload} method="POST" target="_blank" rel="noopener"
              action={KITE_BASKET_ACTION_URL} onSubmit={event => {
                if (disabled || (opened && reopen !== payload)) {
                  event.preventDefault();
                  if (!disabled) setReopen(payload);
                  return;
                }
                setReopen('');
                onLaunch(payload);
              }}>
              <input type="hidden" name="api_key" value={check?.kiteApiKey || ''} />
              <input type="hidden" name="data" value={payload} />
              <Button type="submit" variant={opened ? 'outline' : 'primary'} isDisabled={disabled}>
                {opened ? reopen === payload ? 'Confirm reopen' : 'Opened · Reopen' : 'Open'} {selling ? 'sell' : 'buy'} basket {chunks.length > 1 && (index + 1) + '/' + chunks.length}
                {chunks.length > 1 && ' · ' + display(chunk.reduce((sum, o) => sum + o.price * o.quantity, 0))}
              </Button>
            </form>;
          })}
        </div>
      </section>;
    })}
  </>;
}
