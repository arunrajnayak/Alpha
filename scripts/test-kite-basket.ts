import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { kiteTradingSymbol, toKitePublisherOrders } from '../src/lib/kite-basket';
import { resolveOrderSeries } from '../src/lib/zerodha/order-series';
import type { RebalanceOrderItem } from '../src/lib/types';

function buy(symbol: string, quantity: number, price: number): RebalanceOrderItem {
  return { symbol, exchange: 'NSE', transactionType: 'BUY', orderType: 'LIMIT',
    product: 'CNC', quantity, price, currentPrice: price };
}

test('preflight to Publisher uses NSE series for base and suffixed master records', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'alpha-basket-'));
  const original = process.env.TMPDIR;
  t.after(async () => {
    if (original == null) delete process.env.TMPDIR;
    else process.env.TMPDIR = original;
    await rm(dir, { recursive: true });
  });
  process.env.TMPDIR = dir;
  await mkdir(join(dir, 'alpha_cache'));
  await writeFile(join(dir, 'alpha_cache', 'nse_instruments.json'), JSON.stringify([
    { trading_symbol: 'MOREPENLAB', instrument_type: 'BE' },
    { trading_symbol: 'STLTECH-BE', instrument_type: 'BE' },
    { trading_symbol: 'HFCL', instrument_type: 'EQ' },
  ]));
  const { getInstrumentData } = await import('../src/lib/instrument-service');
  const orders = await resolveOrderSeries([
    buy('STLTECH', 50, 542.8), buy('MOREPENLAB', 750, 72.5),
    { ...buy('HFCL', 300, 173.4), isBE: true },
  ], getInstrumentData);
  assert.equal(orders[0].symbol, 'STLTECH');
  const payload = toKitePublisherOrders(orders);
  assert.deepEqual(payload.map(o => [o.tradingsymbol, o.quantity, o.price]), [
    ['HFCL', 300, 173.4], ['MOREPENLAB-BE', 750, 72.5], ['STLTECH-BE', 50, 542.8],
  ]);
  const edited = await resolveOrderSeries([
    { ...orders[0], transactionType: 'SELL', symbol: 'STLTECH-BE', price: 543, quantity: 40 },
  ], getInstrumentData);
  assert.deepEqual(toKitePublisherOrders(edited)[0], {
    ...payload[2], transaction_type: 'SELL', price: 543, quantity: 40,
  });
  await assert.rejects(resolveOrderSeries([buy('UNKNOWN', 1, 10)], getInstrumentData), /Cannot verify/);
});

test('does not double suffix or modify BSE symbols', async () => {
  const order = { ...buy('TEST', 1, 10), isBE: true };
  assert.equal(kiteTradingSymbol({ ...order, symbol: 'TEST-BE' }), 'TEST-BE');
  const [bse] = await resolveOrderSeries([{ ...order, exchange: 'BSE' }], async () => assert.fail());
  assert.equal(kiteTradingSymbol(bse), 'TEST');
});
