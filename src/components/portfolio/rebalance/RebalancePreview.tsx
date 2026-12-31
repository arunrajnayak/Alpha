import ToolButton from './ToolButton';
import { FileText } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@heroui/react';
import { AlphaModal } from '@/components/ui/AlphaModal';
import { useLiveData } from '@/context/LiveDataContext';
import type { previewRebalance } from '@/lib/rebalance-preview';
import type { BrokerCashMetrics } from '@/lib/types';
import { rupees, timeIST } from './PositionTable';

interface Props {
  preview: ReturnType<typeof previewRebalance>;
  feesSource?: 'kite' | 'estimate';
  broker?: BrokerCashMetrics;
  cashflow: number;
}

export default function RebalancePreview({ preview, cashflow, feesSource, broker }: Props) {
  const [open, setOpen] = useState(false);
  const { privacyMode } = useLiveData();
  const { before, after, buys, sells, charges, cash, sectors } = preview;
  const money = (v: number | null) => (v === null ? 'Unavailable' : privacyMode ? '••••' : rupees(v));
  const details = (entries: Record<string, number | null>) => (
    <dl className="grid grid-cols-2 gap-2">
      {Object.entries(entries).map(([key, value]) => (
        <div key={key}>
          <dt className="text-xs text-muted-foreground">{key}</dt>
          <dd>{money(value)}</dd>
        </div>
      ))}
    </dl>
  );

  return (
    <>
      <ToolButton label="View breakdown" icon={FileText} onClick={() => setOpen(true)} />
      <AlphaModal
        open={open}
        onClose={() => setOpen(false)}
        size="sm"
        maxWidthClass="max-w-xl"
        mobileSheet
        title="Rebalance breakdown"
        footer={
          <Button variant="ghost" size="sm" onPress={() => setOpen(false)}>
            Close
          </Button>
        }
      >
        <div className="space-y-4 text-sm tabular-nums">
          {details({
            'Current holdings': before,
            'Projected at LTP': after,
            Purchases: buys,
            Sales: sells,
            'Cash adjustment': cashflow,
            'Cash after costs': cash,
          })}
          <h3 className="panel-title">Charges & taxes · {feesSource === 'kite' ? 'Kite' : 'Estimate'}</h3>
          {details({
            Brokerage: charges.brokerage,
            STT: charges.stt,
            Exchange: charges.exchangeTurnover,
            SEBI: charges.sebiCharges,
            GST: charges.gst,
            'Stamp duty': charges.stampDuty,
            'DP fees (estimated)': charges.dp,
            Total: charges.totalCharges,
          })}
          <p className="text-xs text-muted-foreground">
            DP fees assume one debit per stock sold. Estimates exclude capital gains tax and slippage.
          </p>
          {broker && (
            <>
              <h3 className="panel-title">Zerodha · {timeIST(Date.parse(broker.lastUpdated))} IST</h3>
              {details({
                'Live balance': broker.liveBalance,
                'Raw cash': broker.rawCash,
                'Utilised debits': broker.utilisedDebits,
                Collateral: broker.collateralMargin,
                'Holding sales': broker.holdingSales,
                'Net margin': broker.net,
              })}
            </>
          )}
          <table className="w-full text-right text-xs">
            <caption className="text-left font-semibold pb-2">Sector share of invested value</caption>
            <thead>
              <tr>
                <th className="text-left">Sector</th>
                <th>Before</th>
                <th>After</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {sectors.map(({ name, beforePct, afterPct }) => (
                <tr key={name} className="border-t border-border">
                  <th scope="row" className="text-left py-2 font-normal">
                    {name}
                  </th>
                  <td>{beforePct.toFixed(2)}%</td>
                  <td>{afterPct.toFixed(2)}%</td>
                  <td>
                    {afterPct > beforePct ? '+' : ''}
                    {(afterPct - beforePct).toFixed(2)} pp
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AlphaModal>
    </>
  );
}
