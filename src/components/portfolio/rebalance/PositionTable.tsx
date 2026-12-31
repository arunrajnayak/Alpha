import { useState, useRef, type ReactNode } from 'react';
import { Button } from '@heroui/react';
import { AlphaModal } from '@/components/ui/AlphaModal';
import {
  ChartNoAxesColumn,
  ChevronDown,
  ChevronUp,
  Lock,
  LockOpen,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { formatCurrency, formatNumber } from '@/lib/format';
import { getTickSize, roundToTick } from '@/lib/tick-utils';
import type { RebalanceOrderItem } from '@/lib/types';
import type { TargetHolding } from '@/lib/rebalance';
import { useLiveData } from '@/context/LiveDataContext';
import type { useRebalancePrices } from './useRebalanceData';
import MarketDepthPanel from './MarketDepthPanel';
import EmptyState from '@/components/ui/EmptyState';

export const timeIST = (time: number) => new Date(time).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false });
export const rupees = (n: number) => formatCurrency(n, 2, 2);

interface NumberFieldProps {
  label: string;
  value: number;
  commit: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  decimals?: number;
  disabled?: boolean;
  masked?: boolean;
  compact?: boolean;
}

export function NumberField({ label, value, commit, min = 0, max = Number.MAX_SAFE_INTEGER, step = 1,
  decimals = 0, disabled, masked, compact }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const dirty = useRef(false);
  const display = Number(value.toFixed(decimals)).toString();
  function finish() {
    setDraft(null);
    if (!dirty.current || draft === null || draft === display) return;
    const n = Number(draft);
    if (!/^\d*\.?\d+$/.test(draft) || (draft.split('.')[1]?.length ?? 0) > decimals ||
      !Number.isFinite(n) || n < min || n > max) {
      setError(true);
      return;
    }
    setError(false);
    commit(n);
  }
  const adjust = (delta: number) => {
    setError(false);
    commit(Number((value + delta).toFixed(decimals)));
  };
  return <span className="rb-input-wrap">
    <span className={'rb-input' + (compact ? ' compact' : '')}>
      {!compact && <button aria-label={'Decrease ' + label} disabled={disabled || value - step < min - 1e-8} onClick={() => adjust(-step)}>−</button>}
      <input aria-label={label} inputMode={decimals ? 'decimal' : 'numeric'} autoComplete="off" disabled={disabled}
        value={draft ?? (masked ? '••••' : display)}
        onFocus={e => { dirty.current = false; setError(false); setDraft(display); e.target.select(); }}
        onChange={e => { dirty.current = true; setDraft(e.target.value.replaceAll(',', '')); }}
        onBlur={finish} aria-invalid={error}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === 'Escape') {
            e.stopPropagation();
            if (e.key === 'Escape') dirty.current = false;
            e.currentTarget.blur();
          }
        }} />
      {!compact && <button aria-label={'Increase ' + label} disabled={disabled || value + step > max} onClick={() => adjust(step)}>+</button>}
    </span>
    {error && <small role="alert" className="text-warning-text">Invalid value</small>}
  </span>;
}

const fields = { symbol: 'Stock', currentWeight: 'Current', targetWeight: 'Target', drift: 'Change', delta: 'Trade qty', value: 'Trade' };
export type Sort = { field: keyof typeof fields; asc: boolean };
export const defaultSort: Sort = { field: 'currentWeight', asc: false };

interface Props {
  rows: TargetHolding[];
  quotes: ReturnType<typeof useRebalancePrices>['quotes'];
  sort: Sort;
  onSort: (s: Sort) => void;
  skipped?: Map<string, string>;
  onEdit?: (row: TargetHolding, action: 'weight' | 'qty' | 'lock' | 'reset' | 'remove' | 'include', n?: number) => void;
  orders?: RebalanceOrderItem[];
  onOrder?: (order: RebalanceOrderItem, patch: Partial<RebalanceOrderItem> | null) => void;
}

function Cell({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return <td data-label={label} className={className}>{children}</td>;
}

export default function PositionTable({ rows, quotes, sort, onSort, skipped, onEdit, orders, onOrder }: Props) {
  const { privacyMode } = useLiveData();
  const [expanded, setExpanded] = useState<string[]>([]);
  const [depth, setDepth] = useState<RebalanceOrderItem | null>(null);

  const bySymbol = new Map(orders?.map(o => [o.symbol, o]));
  const items = rows.map(h => {
    const order = bySymbol.get(h.symbol);
    const delta = h.targetQty - h.currentQty;
    return { ...h, order, delta, drift: h.targetWeight - h.currentWeight, value: Math.abs(delta) * (order?.price ?? h.price) };
  });
  // A sort is a snapshot. Live ticks and edits must never move a stock under the pointer.
  const membership = items.map(item => item.symbol).sort().join('|');
  const sortKey = JSON.stringify([sort.field, sort.asc, membership]);
  const [snapshot, setSnapshot] = useState<{ key: string; rank: Map<string, number> } | null>(null);
  const rank = snapshot?.key === sortKey ? snapshot.rank : null;
  items.sort((a, b) => {
    if (rank) return rank.get(a.symbol)! - rank.get(b.symbol)!;
    const numeric = (row: typeof a) => sort.field === 'targetWeight' && !orders
      ? row.requestedWeight ?? row.targetWeight : Number(row[sort.field]);
    const diff = sort.field === 'symbol' ? a.symbol.localeCompare(b.symbol) : numeric(a) - numeric(b);
    return (sort.asc ? diff : -diff) || a.symbol.localeCompare(b.symbol);
  });
  if (!rank) setSnapshot({ key: sortKey, rank: new Map(items.map((item, i) => [item.symbol, i])) });
  function heading(field: Sort['field'], label = fields[field]) {
    const selected = sort.field === field;
    return <th aria-sort={selected ? sort.asc ? 'ascending' : 'descending' : 'none'}>
      <button onClick={() => onSort({ field, asc: selected ? !sort.asc : field === 'symbol' })}>
        {label} {selected ? sort.asc ? '↑' : '↓' : '↕'}
      </button>
    </th>;
  }
  const priceEdit = (o: RebalanceOrderItem, price: number) => {
    const tick = quotes.get(o.symbol)?.tick;
    if (price > 0) onOrder?.(o, { price: roundToTick(price, tick) });
  };
  if (!rows.length) return <EmptyState title={orders ? 'No orders on this side' : 'No matching holdings'} />;
  return <>
    {items.length > 1 && <div className="rb-mobile-sort">
      <select aria-label="Sort positions" value={sort.field} onChange={e => onSort({ ...sort, field: e.target.value as Sort['field'] })}>
        {Object.entries(orders ? { symbol: 'Stock', currentWeight: 'Weight', targetWeight: 'Target weight', drift: 'Change', delta: 'Trade qty', value: 'Trade value' } : { symbol: 'Stock', currentWeight: 'Current', targetWeight: 'Target', value: 'Trade' }).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <button onClick={() => onSort({ ...sort, asc: !sort.asc })}>{sort.asc ? 'Ascending ↑' : 'Descending ↓'}</button>
    </div>}
    <div className="rb-scroll">
      <table className={orders ? 'rb-table rb-orders' : 'rb-table'}>
        <colgroup>
          <col className="rb-col-stock" /><col className="rb-col-price" /><col className="rb-col-weight" />
          <col className="rb-col-target" />
          {orders ? <>
            <col className="rb-col-change" /><col className="rb-col-input" /><col className="rb-col-trade" /><col className="rb-col-value" />
          </> : <>
            <col className="rb-col-input" /><col className="rb-col-trade" />
          </>}
          <col className="rb-col-actions" />
        </colgroup>
        <thead><tr>
          {heading('symbol')}<th>LTP</th>
          {orders ? <>
            {heading('currentWeight', 'Weight')}{heading('targetWeight', 'Target weight')}{heading('drift', 'Change')}
            <th>Limit price</th>{heading('delta', 'Trade qty')}{heading('value', 'Trade value')}
          </> : <>
            {heading('currentWeight', 'Current')}{heading('targetWeight', 'Target')}
            <th>Target qty</th>{heading('value', 'Trade')}
          </>}
          <th aria-label="Actions" />
        </tr></thead>
        <tbody>{items.map(h => {
          const { symbol, order, delta } = h;
          const quote = quotes.get(symbol);
          const tick = h.tick ?? getTickSize(order?.price ?? h.price);
          const stale = !quote || quote.stale;
          const reason = skipped?.get(symbol);
          const side = delta > 0 ? 'Buy' : delta < 0 ? 'Sell' : 'Hold';
          const color = reason ? 'text-muted-foreground' : delta > 0 ? 'text-gain' : delta < 0 ? 'text-loss' : '';
          const open = expanded.includes(symbol);
          const modified = !order && (delta !== 0 || h.requestedWeight !== undefined || !!h.manual);
          return <tr key={symbol} className={[open && 'rb-expanded', modified && 'rb-modified', !reason && delta && (delta > 0 ? 'rb-buy' : 'rb-sell')].filter(Boolean).join(' ')}>
            <Cell label="Stock" className="rb-symbol">
              <strong>{symbol}</strong>{h.isNew && <small>New</small>}
              <button className="rb-expand" aria-expanded={open} aria-label={'Details for ' + symbol}
                onClick={() => setExpanded(open ? expanded.filter(s => s !== symbol) : [...expanded, symbol])}>
                {open ? <ChevronUp className="size-3.5" aria-hidden /> : <ChevronDown className="size-3.5" aria-hidden />}
              </button>
              {order && reason && <button className="text-warning-text block" onClick={() => onEdit?.(h, 'include')}>{reason} · Include</button>}
            </Cell>
            <Cell label="LTP" className="rb-ltp">
              <span title={quote?.tradeTime ? 'Last trade ' + new Date(quote.tradeTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : 'Exchange time unavailable'}>
                {!!quote?.movement && <span className={quote.movement > 0 ? 'text-gain' : 'text-loss'}>{quote.movement > 0 ? '↑ ' : '↓ '}</span>}
                {h.price ? rupees(h.price) : '—'}
                {stale ? <small className="text-warning-text">{h.price ? 'Stale' : 'Unavailable'}</small> : quote.indicative ? <small>Indicative</small> :
                  order && quote.tradeTime ? <small>Trade {timeIST(quote.tradeTime)} IST</small> : null}
              </span>
            </Cell>
            <Cell label={order ? 'Weight' : 'Current'} className="rb-current"><span>{h.currentWeight.toFixed(2)}%</span></Cell>
            <Cell label={order ? 'Target weight' : 'Target'} className="rb-target">
              {order ? <span>{h.targetWeight.toFixed(2)}%</span> :
                <span><NumberField compact label={symbol + ' target weight'} value={h.requestedWeight ?? h.targetWeight}
                  disabled={h.isLocked || !h.price} max={100} decimals={2} commit={n => onEdit?.(h, 'weight', n)} /> %
                  {Math.abs(h.drift) >= 0.005 && <small className={h.drift > 0 ? 'text-gain' : 'text-loss'}>{(h.drift > 0 ? '+' : '') + h.drift.toFixed(2)} pp</small>}
                </span>}
            </Cell>
            {order ? <>
              <Cell label="Change" className="rb-detail">{Math.abs(h.drift) < .005 ? '—' : (h.drift > 0 ? '+' : '') + h.drift.toFixed(2) + ' pp'}</Cell>
              <Cell label="Limit price" className="rb-limit">
                <span><NumberField label={symbol + ' limit'} value={order.price} min={tick} step={tick} decimals={2}
                  commit={price => priceEdit(order, price)} />
                {Math.abs(order.price - h.price) >= .005 && <small><button className="text-primary-text" disabled={!h.price || stale} onClick={() => priceEdit(order, h.price)}>Use LTP</button>
                  {h.price > 0 && ' · ' + (100 * (order.price / h.price - 1)).toFixed(2) + '%'}</small>}</span>
              </Cell>
              <Cell label="Trade qty" className={color}>
                <NumberField label={symbol + ' order quantity'} value={order.quantity} min={h.lot || 1}
                  step={h.lot} masked={privacyMode} disabled={h.isLocked} max={delta < 0 ? h.currentQty : undefined}
                  commit={quantity => onOrder?.(order, { quantity })} />
              </Cell>
              <Cell label="Trade value" className={color + ' rb-value'}>{privacyMode ? '••••' : h.value ? rupees(h.value) : '—'}</Cell>
            </> : <>
              <Cell label="Target qty" className="rb-quantity">
                <span className="rb-mobile-quantity">Target qty
                  <small className={color}>{reason ? 'Skipped' : delta ? side + (privacyMode ? '' : ' ' + Math.abs(delta)) : ''}</small>
                </span>
                <span className="rb-qty-stack">
                  <NumberField label={symbol + ' target quantity'} value={h.targetQty}
                    masked={privacyMode} disabled={h.isLocked} step={h.lot} commit={n => onEdit?.(h, 'qty', n)} />
                  <small>Held {privacyMode ? '••••' : formatNumber(h.currentQty)}</small>
                </span>
              </Cell>
              <Cell label="Trade" className={color + ' rb-side rb-detail'}>
                {reason ? <span className="text-muted-foreground">Skipped</span> : delta ? <span className="rb-trade-stack">
                  <span className="rb-trade">{side}{privacyMode ? '' : ' ' + Math.abs(delta)}</span>
                  <small>{privacyMode ? '••••' : rupees(h.value)}</small>
                </span> : <span className="text-muted-foreground">—</span>}
              </Cell>
            </>}
            <Cell label="Actions" className="rb-detail">
              <span className="inline-flex">
                {order ? <Button isIconOnly size="sm" variant="ghost" className="rb-tool-btn text-muted-foreground hover:text-ring hover:bg-glass-hover" aria-label={'Market depth ' + symbol} onPress={() => setDepth(order)}><ChartNoAxesColumn className="size-4" aria-hidden /></Button> :
                  <>
                    <Button isIconOnly size="sm" variant="ghost" className={`rb-tool-btn hover:text-ring hover:bg-glass-hover ${h.isLocked ? 'text-ring bg-glass-hover' : 'text-muted-foreground'}`} aria-label={(h.isLocked ? 'Unlock ' : 'Lock ') + symbol}
                      onPress={() => onEdit?.(h, 'lock')}>{h.isLocked ? <Lock className="size-4" aria-hidden /> : <LockOpen className="size-4" aria-hidden />}</Button>
                    {modified && <Button isIconOnly size="sm" variant="ghost" className="rb-tool-btn text-muted-foreground hover:text-ring hover:bg-glass-hover" aria-label={'Reset ' + symbol} isDisabled={h.isLocked} onPress={() => onEdit?.(h, 'reset')}><RotateCcw className="size-4" aria-hidden /></Button>}
                  </>}
                <Button isIconOnly size="sm" variant="ghost" className="rb-tool-btn text-muted-foreground hover:text-ring hover:bg-glass-hover" aria-label={(order || h.isNew ? 'Remove ' : 'Exit ') + symbol} isDisabled={!order && h.isLocked}
                  onPress={() => order ? onOrder?.(order, null) : onEdit?.(h, 'remove')}><Trash2 className="size-4" aria-hidden /></Button>
              </span>
            </Cell>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <AlphaModal
      open={!!depth}
      onClose={() => setDepth(null)}
      size="md"
      maxWidthClass="max-w-xl"
      mobileSheet
      title={depth ? `${depth.symbol} · Market depth` : undefined}
    >
      {depth && (
        <MarketDepthPanel
          key={depth.symbol}
          symbol={quotes.get(depth.symbol)?.canonical || depth.symbol}
          onClose={() => setDepth(null)}
          onSelectPrice={price => {
            priceEdit(depth, price);
            setDepth(null);
          }}
        />
      )}
    </AlphaModal>
  </>;
}
