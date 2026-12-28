'use client';

import { useEffect, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, ToggleButton } from '@mui/material';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowRotateLeft, faArrowRotateRight, faRotate, faXmark, faCopy, faSliders, faClockRotateLeft, faLock, faLockOpen, faScaleBalanced, faShuffle, faWallet, faPlus, faTriangleExclamation, faFilter } from '@fortawesome/free-solid-svg-icons';
import { useLiveData } from '@/context/LiveDataContext';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import {
  addStock, applyEquiweight, editHolding, holdingsSignature, initializeRebalanceState, money, planOrders,
  recalculateOnCashflowChange, recalculateOnQtyChange, recalculateOnWeightChange, redistribute, removeStock,
  restoreLimits, restorePlan, revalue, savePlan, type RebalanceState, type TargetHolding,
} from '@/lib/rebalance';
import { fitOrders, funding, planningTrades, previewRebalance } from '@/lib/rebalance-preview';
import { roundToTick } from '@/lib/tick-utils';
import type { DematReconciliationResult, RebalanceInputHolding, RebalanceOrderItem } from '@/lib/types';
import { useOrderCheck, useRebalancePrices, type useBrokerFunds } from './rebalance/useRebalanceData';
import PositionTable, { defaultSort, NumberField, rupees, timeIST } from './rebalance/PositionTable';
import ToolButton from './rebalance/ToolButton';
import StockSearch from './rebalance/StockSearch';
import RebalancePreview from './rebalance/RebalancePreview';
import RebalanceRefineStep from './rebalance/RebalanceRefineStep';
import './rebalance/rebalance.css';

interface Props {
  currentHoldings: RebalanceInputHolding[];
  onClose: () => void;
  onRefreshHoldings: () => Promise<unknown>;
  onReconcile: () => Promise<void>;
  reconciliation: DematReconciliationResult | null;
  funds: ReturnType<typeof useBrokerFunds>;
}

const storage = 'rebalance-draft-v2';
const legacy = 'rebalance-draft-v1';
const filters = ['All', 'Buys', 'Sells', 'Locked', 'New', 'Skipped', 'Unchanged'] as const;
const empty: RebalanceOrderItem[] = [];
interface Draft {
  state: RebalanceState;
  orders?: RebalanceOrderItem[];
  removed: RebalanceOrderItem[];
}

function start(current: RebalanceInputHolding[]) {
  let notice = '';
  let state = initializeRebalanceState(current);
  try {
    const raw = sessionStorage.getItem(storage) ?? sessionStorage.getItem(legacy);
    if (raw) {
      state = restorePlan(raw, current);
      try {
        const { reviewing, ...limits } = restoreLimits(raw, state);
        return { draft: { state, ...limits }, reviewing, notice: limits.orders
          ? 'Draft restored. Check saved limits against current prices.' : 'Draft restored.' };
      } catch {
        notice = 'Allocation restored. Saved orders were invalid. Review them again.';
      }
    }
  } catch {
    notice = 'Saved draft could not be matched to these holdings. Started a fresh plan.';
  }
  return { draft: { state, removed: [] }, reviewing: false, notice };
}

export default function RebalanceModal(props: Props) {
  const signature = holdingsSignature(props.currentHoldings);
  const [initial] = useState(signature);
  return <Workspace key={signature} {...props} changed={signature !== initial} />;
}

function Workspace({ currentHoldings, onClose, funds, reconciliation, onRefreshHoldings, onReconcile, changed }: Props & { changed: boolean }) {
  const { privacyMode } = useLiveData();
  const [initial] = useState(() => start(currentHoldings));
  const [notice, notify] = useState(changed ? 'Positions changed. Check the refreshed plan before reviewing orders.' : initial.notice);
  const [history, setHistory] = useState<{ past: Draft[]; now: Draft; future: Draft[] }>({
    past: [], now: initial.draft, future: [],
  });
  const draft = history.now;
  const [review, setReview] = useState(initial.reviewing);
  const [saveFailed, setSaveFailed] = useState(false);
  const [sort, setSort] = useState(defaultSort);
  const [fundingOpen, setFundingOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [filter, setFilter] = useState<typeof filters[number]>('All');
  const [withdraw, setWithdraw] = useState(initial.draft.state.cashflow < 0);
  const [confirm, setConfirm] = useState<'fit' | 'reset' | null>(null);
  const [launched, setLaunched] = useState<string[]>([]);
  const symbols = draft.state.holdings.map(h => h.symbol);
  const feed = useRebalancePrices(symbols, review);
  const { quotes } = feed;
  const holdingsBySymbol = new Map(currentHoldings.map(h => [h.symbol, h]));
  const state = revalue(draft.state, draft.state.holdings.map(h => {
    const q = quotes.get(h.symbol);
    const holding = holdingsBySymbol.get(h.symbol);
    return { ...h, price: q?.price ?? (holding && Number.isFinite(holding.price) && holding.price > 0 ? holding.price : h.price), tick: q?.tick, lot: q?.lot };
  }));
  const orders = review ? draft.orders ?? empty : empty;
  const check = useOrderCheck(orders);
  const broker = funds.data?.success && !funds.isError ? funds.data.data : undefined;
  const preview = previewRebalance(state, review ? orders : undefined,
    check.data?.chargesSource === 'kite' ? check.data.charges : undefined);
  const { summary, shortage } = preview;
  const allLocked = state.holdings.length > 0 && state.holdings.every(h => h.isLocked);
  const stale = state.holdings.filter(h => !quotes.get(h.symbol)?.price || quotes.get(h.symbol)?.stale);
  const missing = state.holdings.some(h => !(h.price > 0));
  const checked = Math.max(0, ...symbols.map(s => quotes.get(s)?.checked ?? 0));
  const display = (n: number) => privacyMode ? '••••' : rupees(n);
  const positions = new Set(orders.map(o => o.symbol));
  const oversells = orders.filter(o => {
    if (o.transactionType !== 'SELL') return false;
    const item = reconciliation?.items.find(h => h.symbol === (quotes.get(o.symbol)?.canonical ?? o.symbol));
    return item && o.quantity > item.dematQty;
  });
  const discrepancies = reconciliation?.items.filter(item => positions.has(item.symbol) && item.status !== 'matched')
    .map(item => item.symbol) ?? [];

  const refreshFunds = funds.refetch;
  useEffect(() => {
    void refreshFunds();
    void onRefreshHoldings();
    if (review) void onReconcile();
    const resume = () => {
      if (!document.hidden) {
        void onRefreshHoldings();
        void refreshFunds();
        if (review) void onReconcile();
      }
    };
    window.addEventListener('focus', resume);
    return () => window.removeEventListener('focus', resume);
  }, [refreshFunds, onRefreshHoldings, onReconcile, review]);

  function refresh() {
    feed.refresh();
    void refreshFunds();
    void onRefreshHoldings();
    if (review && orders.length) {
      void onReconcile();
      void check.refetch();
    }
  }
  function persist(next: Draft, reviewing: boolean) {
    try {
      sessionStorage.setItem(storage, savePlan(next.state, currentHoldings, {
        orders: next.orders, removed: next.removed, reviewing,
      }));
      setSaveFailed(false);
    } catch { setSaveFailed(true); }
  }
  function push(next: Draft) {
    persist(next, review);
    setHistory(h => ({ past: [...h.past.slice(-49), h.now], now: next, future: [] }));
    setWithdraw(next.state.cashflow < 0 || (next.state.cashflow === 0 && withdraw));
    notify('');
  }
  function change(next: RebalanceState) {
    push({ state: next, removed: [] });
  }
  function travel(back: boolean) {
    const { past, now, future } = history;
    const next = back ? past.at(-1) : future[0];
    if (!next) return;
    setHistory(back ? { past: past.slice(0, -1), now: next, future: [now, ...future] }
      : { past: [...past, now], now: next, future: future.slice(1) });
    setWithdraw(next.state.cashflow < 0);
    persist(next, review && !!next.orders);
    if (!next.orders) setReview(false);
  }
  function reset() {
    notify('');
    try { sessionStorage.removeItem(storage); sessionStorage.removeItem(legacy); setSaveFailed(false); } catch { notify('Unable to clear stored draft.'); }
    setHistory({ past: [], now: { state: initializeRebalanceState(currentHoldings), removed: [] }, future: [] });
    setFilter('All');
    setReview(false);
    setWithdraw(false);
    setConfirm(null);
    refresh();
  }
  function openReview() {
    const next = draft.orders ? draft : { ...draft, orders: planOrders(state) };
    persist(next, true);
    setHistory(h => ({ ...h, now: next }));
    setReview(true);
    notify('');
  }
  function edit(h: TargetHolding, action: string, n = 0) {
    switch (action) {
      case 'weight': change(recalculateOnWeightChange(state, h.symbol, n)); break;
      case 'qty': change(recalculateOnQtyChange(state, h.symbol, n)); break;
      case 'lock': change(editHolding(state, h.symbol, { isLocked: !h.isLocked })); break;
      case 'remove': change(removeStock(state, h.symbol)); break;
      case 'include': change(editHolding(state, h.symbol, { manual: true })); break;
      case 'reset': change(editHolding(state, h.symbol, { targetQty: h.currentQty, manual: false, requestedWeight: undefined })); break;
    }
  }
  function editOrder(order: RebalanceOrderItem, patch: Partial<RebalanceOrderItem> | null) {
    if (!patch) {
      push({ ...draft, orders: orders.filter(o => o.symbol !== order.symbol), removed: [...draft.removed, order] });
      return;
    }
    push({ ...draft, orders: orders.map(o => o.symbol === order.symbol ? {
      ...o, ...patch, targetQty: (o.currentQty ?? 0) + (o.transactionType === 'BUY' ? 1 : -1) * (patch.quantity ?? o.quantity),
    } : o) });
  }
  function allocate() {
    push({ ...draft, state: revalue({ ...state, cashflow: money(state.cashflow + shortage) }) });
  }
  const original = review ? orders : confirm !== 'fit' ? empty : planOrders(state).map(o => ({ ...o, price: o.currentPrice }));
  const feeFloor = check.data?.chargesSource === 'kite' ? preview.charges.totalCharges : 0;
  const fitted = confirm === 'fit' ? fitOrders(state, original, feeFloor) : original;
  const fitBudget = funding(fitted, state.cashflow, state.dpFee);
  const fitCash = money(fitBudget.cash - Math.max(0, feeFloor - fitBudget.charges.totalCharges));
  const adjustments = original.flatMap(o => {
    const quantity = fitted.find(f => f.symbol === o.symbol)?.quantity ?? 0;
    return quantity !== o.quantity ? [{ order: o, quantity }] : [];
  });
  function applyFit() {
    if (review) {
      push({ ...draft, orders: fitted.map(o => ({ ...o, targetQty: (o.currentQty ?? 0) +
        (o.transactionType === 'BUY' ? o.quantity : -o.quantity) })),
        removed: [...draft.removed, ...adjustments.filter(a => !a.quantity).map(a => a.order)] });
    } else {
      change(adjustments.reduce((result, { order, quantity }) =>
        recalculateOnQtyChange(result, order.symbol, (order.currentQty ?? 0) + quantity), state));
    }
    setConfirm(null);
  }
  const visible = state.holdings.filter(h => {
    switch (filter) {
      case 'Buys': return h.targetQty > h.currentQty && !summary.skipped.has(h.symbol);
      case 'Sells': return h.targetQty < h.currentQty && !summary.skipped.has(h.symbol);
      case 'Locked': return h.isLocked;
      case 'New': return h.isNew;
      case 'Skipped': return summary.skipped.has(h.symbol);
      case 'Unchanged': return h.targetQty === h.currentQty;
      default: return true;
    }
  });
  const tradeCount = review ? orders.length : summary.actions.length;
  const waitForQuote = feed.fetching && stale.some(h => summary.actions.some(a => a.symbol === h.symbol));
  const blocked = oversells.length > 0 || check.isError || !!summary.warnings.length || stale.some(h => positions.has(h.symbol));
  const copy = async () => {
    const lines = (review ? orders : planningTrades(state)).map(o =>
      [o.transactionType, o.symbol, o.quantity, '@', rupees(o.price)].join(' '));
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      notify('Trades copied.');
    } catch { notify('Could not copy trades. Check clipboard access.'); }
  };
  return <Dialog open fullScreen onClose={onClose} aria-labelledby="rebalance-title"
    slotProps={{ paper: { className: 'rb-workspace', sx: { borderRadius: 0, border: 0, backgroundColor: 'var(--background)', backgroundImage: 'none' } } }}>
    <div className="rb-body" key={review ? 'review' : 'plan'}>
      <div className="rb-frame page-stack">
        <header className="page-toolbar">
          <div>
            <h1 className="page-title gradient-text" id="rebalance-title">{review ? 'Review orders' : 'Rebalance'}</h1>
            <div className="rb-status">
              <span className={'rb-dot ' + (stale.length ? 'bg-warning' : feed.active ? 'bg-gain' : 'bg-muted-foreground')} />
              {feed.preOpen ? 'Pre-open' : !feed.active ? 'Market closed' : feed.streamStatus === 'connected' ? 'Live' : 'Polling'}
              {review && feed.active && ' · 5s'}{checked > 0 && ' · ' + timeIST(checked) + ' IST'}
            </div>
          </div>
          <div className="rb-account">
            <span className="rb-caption">Zerodha <b>{broker ? display(broker.availableCash) : funds.isFetching ? '…' : '—'}</b></span>
            {state.cashflow !== 0 && <span className="rb-caption">{state.cashflow < 0 ? 'Withdraw' : 'Invest'} <b>{display(Math.abs(state.cashflow))}</b></span>}
            {!review && <ToolButton label="Adjust funds" icon={faWallet} active={fundingOpen} onClick={() => setFundingOpen(!fundingOpen)} />}
          </div>
          <div className="rb-tools">
            <ToolButton icon={faRotate} label="Refresh prices and funds" onClick={refresh} spinning={feed.fetching} />
            <ToolButton icon={faArrowRotateLeft} label="Undo" disabled={!history.past.length} onClick={() => travel(true)} />
            <ToolButton icon={faArrowRotateRight} label="Redo" disabled={!history.future.length} onClick={() => travel(false)} />
            <ToolButton icon={faClockRotateLeft} label="Reset plan" onClick={() => setConfirm('reset')} />
            <ToolButton icon={faXmark} label="Close rebalance" onClick={onClose} />
          </div>
        </header>

        {fundingOpen && !review && <div className="rb-controls rb-funding">
                <SegmentedControl size="small" exclusive value={withdraw ? 'withdraw' : 'add'} aria-label="Cash adjustment"
                  onChange={(_, mode) => {
                    if (!mode) return;
                    const negative = mode === 'withdraw';
                    if (state.cashflow) change(recalculateOnCashflowChange(state, Math.abs(state.cashflow) * (negative ? -1 : 1)));
                    setWithdraw(negative);
                  }}>
                  <ToggleButton value="add">Invest</ToggleButton><ToggleButton value="withdraw">Withdraw</ToggleButton>
                </SegmentedControl>
                ₹ <NumberField compact label="Cash adjustment" decimals={2} masked={privacyMode} value={Math.abs(state.cashflow)}
                  max={withdraw ? state.totalEquity : undefined} commit={n => change(recalculateOnCashflowChange(state, withdraw ? -n : n))} />
                <ToolButton icon={faWallet} label="Use available funds" disabled={!broker || broker.availableCash <= 0}
                  onClick={() => { if (broker) change(recalculateOnCashflowChange(state, broker.availableCash)); }} />
        </div>}
        {!review ? <>
          <section className="glass-card rb-section">
            <div className="page-toolbar rb-allocation">
              <div className={'rb-controls rb-search' + (searchOpen ? ' open' : '')}>
                <StockSearch symbols={symbols} add={stock => {
                  change(addStock(state, stock.symbol, 0, stock.sector));
                  setFilter('All');
                  setSearchOpen(false);
                }} />
              </div>
              <SegmentedControl exclusive size="small" aria-label="Filter holdings" value={filter} onChange={(_, v) => { if (v) setFilter(v); }}>
                {filters.map(f => <ToggleButton key={f} value={f}>{f}{f === 'All' ? ' · ' + state.holdings.length : f === 'Skipped' && summary.skipped.size > 0 ? ' · ' + summary.skipped.size : ''}</ToggleButton>)}
              </SegmentedControl>
              <div className="rb-tools">
                <span className="rb-add"><ToolButton icon={faPlus} label="Search stocks" active={searchOpen} onClick={() => setSearchOpen(!searchOpen)} /></span>
                <ToolButton icon={faScaleBalanced} label="Equal weight" disabled={allLocked || missing} onClick={() => change(applyEquiweight(state))} />
                <ToolButton icon={faShuffle} label="Redistribute proportionally" disabled={allLocked || missing} onClick={() => change(redistribute(state))} />
                <ToolButton icon={allLocked ? faLockOpen : faLock} label={allLocked ? 'Unlock all' : 'Lock all'} onClick={() => change(revalue(state, state.holdings.map(h => ({ ...h, isLocked: !allLocked }))))} />
                <ToolButton icon={faSliders} label="Trade settings" active={settings} onClick={() => setSettings(!settings)} />
              </div>
            </div>
            {settings && (
              <div className="rb-controls rb-advanced">
                <label>Drift (pp) <NumberField compact label="Drift threshold" decimals={3} value={state.diffThreshold * 100}
                  max={100} commit={n => change({ ...state, diffThreshold: n / 100 })} /></label>
                <label>Min trade ₹ <NumberField compact label="Minimum trade" decimals={2} value={state.minTrade} commit={n => change({ ...state, minTrade: n })} /></label>
                <label>DP per sell ₹ <NumberField compact label="DP fee" decimals={2} value={state.dpFee} commit={n => change({ ...state, dpFee: n })} /></label>
              </div>
            )}
            <PositionTable rows={visible} sort={sort} onSort={setSort} quotes={quotes} skipped={summary.skipped} onEdit={edit} />
          </section>
        </> : <RebalanceRefineStep orders={orders} removed={draft.removed} projected={preview.projected} quotes={quotes}
          onChange={editOrder} onRestore={o => push({ ...draft, orders: [...orders, o], removed: draft.removed.filter(item => item !== o) })}
          onResetPrices={() => push({ ...draft, orders: orders.map(o => {
            const h = state.holdings.find(row => row.symbol === o.symbol);
            return h?.price && !quotes.get(o.symbol)?.stale ? { ...o, price: roundToTick(h.price, h.tick) } : o;
          }) })}
          sort={sort} funds={broker} check={check.data} pending={orders.length > 0 && (check.isPending || check.isFetching)}
          shortage={shortage} discrepancies={discrepancies} blocked={blocked} launched={launched}
          onLaunch={id => { setLaunched(prev => [...new Set([...prev, id])]); notify('Basket opened for review. Verify execution in Kite.'); }} />}
      </div>
    </div>
    <footer className="rb-footer">
      <div className="rb-frame rb-alerts">
        {saveFailed && <Alert severity="error">Autosave failed. Check browser storage before closing.
          <Button onClick={() => persist(draft, review)}>Retry</Button></Alert>}
        {notice && <Alert severity="info" onClose={() => notify('')}>{notice}</Alert>}
        {!broker && !funds.isPending && <Alert severity="warning">
          {funds.data && !funds.data.success && funds.data.isAuthError ? 'Zerodha session inactive or expired.' : 'Zerodha funds unavailable.'}
          <Button onClick={() => void refreshFunds()}>Retry</Button><Button href="/settings" target="_blank">Connect Zerodha</Button>
        </Alert>}
        {stale.length > 0 && (checked > 0 || !feed.fetching) && <Alert severity="warning">Stale or missing prices for {stale.map(h => h.symbol).join(', ')}. Refresh before sending affected orders.</Alert>}
        {summary.warnings.length > 0 && <Alert severity="error">{summary.warnings.join(' · ')}</Alert>}
        {oversells.length > 0 && <Alert severity="error">Sell quantity exceeds demat holdings for {oversells.map(o => o.symbol).join(', ')}. Reduce the quantity or refresh holdings.</Alert>}
        {check.isError && review && <Alert severity="error">{check.error.message} <Button onClick={() => void check.refetch()}>Retry</Button></Alert>}
        {shortage > 0 && <div className="rb-warning" role="alert">
          <b><FontAwesomeIcon icon={faTriangleExclamation} /> Over budget after fees & taxes</b>
          <div className="rb-controls">
            <Button size="small" variant="outlined" onClick={() => setConfirm('fit')}>Fit to budget</Button>
            <Button size="small" onClick={allocate}>Allocate {display(shortage)}</Button>
            {!review && <ToolButton label="Review purchases" icon={faFilter} active={filter === 'Buys'}
              onClick={() => setFilter(filter === 'Buys' ? 'All' : 'Buys')} />}
          </div>
        </div>}
      </div>
      <div className="rb-frame page-toolbar">
        <div className="rb-totals">
          <span>Sell <b className="text-loss">{display(preview.sells)}</b></span>
          <span>Buy <b className="text-gain">{display(preview.buys)}</b></span>
          <span>Charges & taxes <b>{display(preview.charges.totalCharges)}</b></span>
          <span className={shortage ? 'text-warning-text' : ''}>{shortage ? 'Shortfall' : 'Remaining'} <b>{display(Math.abs(preview.cash))}</b></span>
        </div>
        <div className="rb-controls">
          <RebalancePreview preview={preview} broker={broker} cashflow={state.cashflow} feesSource={check.data?.chargesSource} />
          {!privacyMode && <ToolButton label="Copy trades" icon={faCopy} disabled={!tradeCount} onClick={copy} />}
          <Button variant="contained" className="btn-gradient" disabled={!review && (waitForQuote || !tradeCount || !!summary.warnings.length)}
            onClick={() => { if (review) { persist(draft, false); setReview(false); } else openReview(); }}>{review ? 'Back to plan' : 'Review orders · ' + tradeCount}</Button>
        </div>
      </div>
    </footer>
    <Dialog open={!!confirm} onClose={() => setConfirm(null)} aria-labelledby="rb-confirm">
      <DialogTitle id="rb-confirm">{confirm === 'reset' ? 'Reset allocation?' : 'Fit to budget'}</DialogTitle>
      <DialogContent>
        {confirm === 'reset' ? 'Clear the saved draft and edits, then refresh holdings and prices.' : <>
          {adjustments.map(({ order, quantity }) => <p key={order.symbol}>{order.symbol} · {privacyMode ? '••••' : order.quantity + ' → ' + quantity}</p>)}
          {!adjustments.length && <p>No unlocked purchases can be reduced further.</p>}
          <p>Estimated cash after changes {display(fitCash)}</p>
          <p className="text-sm text-muted-foreground">Locked positions stay fixed. Kite charges will be checked again during review.</p>
        </>}
      </DialogContent>
      <DialogActions><Button onClick={() => setConfirm(null)}>Cancel</Button>
        <Button variant="contained" disabled={confirm === 'fit' && !adjustments.length}
          onClick={confirm === 'reset' ? reset : applyFit}>{confirm === 'reset' ? 'Reset' : 'Apply changes'}</Button>
      </DialogActions>
    </Dialog>
  </Dialog>;
}
