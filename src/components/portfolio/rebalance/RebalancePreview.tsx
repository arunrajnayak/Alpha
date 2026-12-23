'use client';

import { useState } from 'react';
import { Button, Dialog, DialogTitle, DialogContent, DialogActions } from '@mui/material';
import { useLiveData } from '@/context/LiveDataContext';
import { formatCurrency } from '@/lib/format';
import { previewRebalance } from '@/lib/rebalance-preview';
import type { RebalanceState } from '@/lib/rebalance';

export default function RebalancePreview({ state }: { state: RebalanceState }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button size="small" onClick={() => setOpen(true)}>Preview</Button>
    <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm" aria-labelledby="preview-title">
      <DialogTitle id="preview-title">Rebalance preview</DialogTitle>
      <DialogContent dividers>{open && <Projection state={state} />}</DialogContent>
      <DialogActions>
        <Button onClick={() => setOpen(false)}>Back to weights</Button>
      </DialogActions>
    </Dialog>
  </>;
}

function Projection({ state }: { state: RebalanceState }) {
  const { privacyMode } = useLiveData();
  const { before, after, cash, charges, summary, sectors } = previewRebalance(state);
  const money = (value: number) => privacyMode ? '••••' : formatCurrency(value, 2, 2);
  const amounts = [
    ['Current holdings', before], ['Projected holdings', after],
    ['Purchases', summary.totalBuyValue], ['Sales', summary.totalSellValue],
    ['Cash adjustment', state.cashflow], ['Estimated charges', charges.totalCharges],
  ] as const;
  return <div className="space-y-4 text-sm tabular-nums">
    <p>{summary.actions.length} proposed trades at the displayed prices. No orders will be sent.</p>
    {state.holdings.some(row => row.price <= 0 || !Number.isFinite(row.price)) &&
      <p role="alert" className="text-warning-text">Some prices are missing. Exposure and cash estimates may be incomplete.</p>}
    <dl className="grid grid-cols-2 gap-3">
      {amounts.map(([label, value]) => <div key={label}>
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="break-words font-medium">{money(value)}</dd>
      </div>)}
    </dl>
    <div className={cash < -0.005 ? 'text-warning-text' : 'text-gain'}>
      {cash < -0.005 ? 'Additional cash needed' : 'Cash remaining'} {money(Math.abs(cash))}
    </div>
    <table className="w-full text-right text-xs">
      <caption className="text-left font-semibold pb-2">Sector share of invested value</caption>
      <thead><tr><th className="text-left">Sector</th><th>Before</th><th>After</th><th>Change</th></tr></thead>
      <tbody>{sectors.map(({ name, beforePct, afterPct }) =>
        <tr key={name} className="border-t border-border">
          <th scope="row" className="text-left py-2 font-normal">{name}</th>
          <td>{beforePct.toFixed(1)}%</td><td>{afterPct.toFixed(1)}%</td>
          <td>{afterPct > beforePct ? '+' : ''}{(afterPct - beforePct).toFixed(1)} pp</td>
        </tr>)}</tbody>
    </table>
    <p className="text-xs text-muted-foreground">Includes only proposed orders after rounding and trade thresholds.
      Cash uses the entered deposit or withdrawal. Broker cash is included only if entered.
      Estimates assume NSE delivery with zero brokerage and include STT, exchange, SEBI, stamp duty and GST.
      DP fees, slippage and capital gains tax are excluded.</p>
    {privacyMode && <p className="text-xs">Privacy mode hides cash amounts.</p>}
  </div>;
}
