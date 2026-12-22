import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fallbackTiming, resolveSession, snapshotReadyAt } from '../src/lib/market-session';

const at = (time: string, date = '2026-12-22') => new Date(`${date}T${time}:00+05:30`);
const normal = fallbackTiming('2026-12-22');

test('weekday fallback uses IST and excludes the close instant', () => {
  assert.ok(resolveSession(at('09:00'), null, null).isPreOpen);
  assert.ok(resolveSession(at('09:15'), null, null).isOpen);
  assert.ok(resolveSession(at('15:44'), null, null).isOpen);
  const closed = resolveSession(at('15:45'), null, null);
  assert.equal(closed.isOpen, false);
  assert.deepEqual(snapshotReadyAt(closed.closeTime!), at('16:00'));
});

test('NSE timings override defaults and unrelated exchanges', () => {
  const early = { ...normal, end_time: +at('13:00') };
  const closed = resolveSession(at('13:00'), [{ ...normal, exchange: 'NFO' }, early], null);
  assert.equal(closed.isOpen, false);
  assert.deepEqual(snapshotReadyAt(closed.closeTime!), at('13:15'));
  assert.ok(resolveSession(at('16:05'), [{ ...normal, end_time: +at('16:30') }], null).isOpen);
});

test('holidays stay closed and special weekend hours are honored', () => {
  assert.equal(resolveSession(at('12:00'), [], null).closeTime, undefined);
  const sunday = at('12:00', '2026-12-20');
  assert.equal(resolveSession(sunday, null, null).isOpen, false);
  assert.ok(resolveSession(sunday, [fallbackTiming('2026-12-20')], null).isOpen);
});

test('auction order entry is distinct from exchange trading', () => {
  const now = at('15:25');
  const resolve = (status: string, cas: string) => resolveSession(now, [normal], {
    exchange: 'NSE', status, last_updated: +now,
    cas_eligible_status: { status: cas, last_updated: +now },
  });
  assert.ok(resolve('NORMAL_CLOSE', 'CAS_LM_START').isCAS);
  assert.ok(resolve('NORMAL_CLOSE', 'CAS_M_STOP').isOpen);
  assert.equal(resolve('NORMAL_CLOSE', 'CAS_STOP').isOpen, false);
  assert.equal(resolve('NORMAL_OPEN', 'CTS_CLOSE').isCAS, false);
  assert.equal(resolve('NORMAL_OPEN', 'CAS_STOP').isCAS, false);
  assert.ok(resolve('NORMAL_OPEN', 'CAS_STOP').isOpen);
});

test('stale status cannot override today or extend the last session', () => {
  assert.ok(resolveSession(at('10:00'), [normal], {
    exchange: 'NSE', status: 'NORMAL_CLOSE', last_updated: +at('15:45', '2026-12-21'),
  }).isOpen);
  assert.equal(resolveSession(at('15:45'), [normal], {
    exchange: 'NSE', status: 'NORMAL_OPEN', last_updated: +at('09:15'),
    cas_eligible_status: { status: 'CAS_M_STOP', last_updated: +at('15:25') },
  }).isOpen, false);
});
