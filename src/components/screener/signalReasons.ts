import type { ScreenerRow } from '@/app/actions/screener';
import { WARNING_MAX_RANK } from '@/lib/screener/rank-band';

function formatCircuitLimit(bandWidthPct: number): string {
  // circuitBandPct stores total width (UC - LC) / LC * 100 (e.g. 10.5% = ±5%, 4.1% = ±2%).
  const b = bandWidthPct / 100;
  const pct = Math.round((b / (2 + b)) * 100);
  return `±${pct}% daily circuit`;
}

export function tradingRestriction(isBE: boolean, band: number | null) {
  const circuit = band != null && band < 15 ? formatCircuitLimit(band) : '';
  if (!isBE) return circuit;
  return circuit ? `BE (Trade-to-Trade) · ${circuit}` : 'BE (Trade-to-Trade)';
}

export function signalReasons(row: ScreenerRow, signal: NonNullable<ScreenerRow['exitSignal']>) {
  const lines: string[] = [];
  const red = signal.signalType === 'red';
  const reason = signal.isUnranked ? signal.unrankedReason : undefined;
  const beReason = reason === 'BE category (Trade-to-Trade)';
  if (signal.byRank) {
    lines.push(`Rank #${row.rank}${red ? '' : ` (51–${WARNING_MAX_RANK})`}`);
  }
  if (signal.byFilter) {
    // The screener can already report the stricter 30% ATH cutoff.
    const filters = reason && !beReason ? reason.split(', ') : [];
    const ath = filters.includes('> 30% below ATH') ? 30 : 25;
    lines.push(`Below 200 DMA and > ${ath}% below ATH`);
    const other = filters.filter(f => f !== 'Below 200 DMA' && f !== '> 30% below ATH');
    if (other.length) lines.push(other.join(', '));
  } else if (signal.isUnranked && !beReason) {
    lines.push(reason || 'Unranked');
  }
  if (!red || beReason) {
    const restriction = tradingRestriction(signal.isBE || beReason, row.circuitBandPct);
    if (restriction) lines.push(restriction);
  }
  if (signal.by50Dma && !signal.byFilter) lines.push('Below 50 DMA');
  if (signal.byDrawdown || signal.byDrawdownWarn) {
    lines.push(`Down > ${signal.byDrawdown ? 25 : 20}% from peak since entry`);
  }
  if (red && signal.protected) lines.push('Min hold not met (< 14 days)');
  return lines;
}
