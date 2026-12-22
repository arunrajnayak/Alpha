import { GoogleGenerativeAI } from '@google/generative-ai';
import { logger } from '@/lib/logger';
import { rankBand, WARNING_MAX_RANK } from '@/lib/screener/rank-band';
import type { ReportData, ExitCandidate, WarnCandidate } from './types';

const aiLogger = logger.scope('ReportAI');
const WATCH_LIMIT = 2;

// Only the screener decides which actions are allowed. Gemini can select which
// warnings to highlight, but its prose never becomes a trading instruction.
async function prioritizeWarnings(warnings: WarnCandidate[]): Promise<WarnCandidate[]> {
  const key = process.env.GEMINI_API_KEY;
  if (!key || warnings.length <= WATCH_LIMIT) return warnings;

  try {
    const model = new GoogleGenerativeAI(key).getGenerativeModel({
      model: process.env.GEMINI_MODEL ?? 'gemini-3.1-flash-lite',
      systemInstruction: `Choose the ${WATCH_LIMIT} warnings closest to a momentum exit.
Rank above ${WARNING_MAX_RANK} triggers an exit. Ranks 51–${WARNING_MAX_RANK} need both a close below the 50 DMA
and a drawdown over 20% from the peak since entry. Unranked holdings can exit
on drawdown over 25% or failure of both long-term trend checks.
Prioritize overlapping triggers. Return only a JSON array of distinct numeric IDs, highest priority first.`,
    });
    const result = await model.generateContent({
      contents: [{ role: 'user', parts: [{ text: JSON.stringify(
        warnings.map((warning, id) => ({ id, ...warning })),
      ) }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0, maxOutputTokens: 256 },
    }, { timeout: 5000 });
    const ids: unknown = JSON.parse(result.response.text());
    if (Array.isArray(ids) && ids.length === WATCH_LIMIT && new Set(ids).size === WATCH_LIMIT
        && ids.every(id => Number.isInteger(id) && id >= 0 && id < warnings.length)) {
      return ids.map(id => warnings[id]);
    }
  } catch (error) {
    aiLogger.warn('Using screener order for warnings', error);
  }
  return warnings;
}

function describe(signal: ExitCandidate | WarnCandidate): string {
  const reasons: string[] = [];
  if (signal.rank == null) reasons.push('unranked');
  else if (signal.byRank) {
    reasons.push(`rank ${signal.rank}`);
    if (rankBand(signal.rank) === 'exit') return `${signal.symbol} (${reasons[0]})`;
  }
  if ('byFilter' in signal && signal.byFilter) reasons.push('below 200 DMA and 75% of ATH');
  else if (signal.by50Dma) reasons.push('below 50 DMA');
  if ('byDrawdown' in signal && signal.byDrawdown) reasons.push('over 25% off peak');
  else if (signal.byDrawdownWarn) reasons.push('over 20% off peak');
  if (signal.isBE) reasons.push('BE');
  if ('narrowCircuit' in signal && signal.narrowCircuit) reasons.push('narrow circuit');
  return reasons.length ? `${signal.symbol} (${reasons.join(', ')})` : signal.symbol;
}

function overflow(count: number, section: string): string {
  return count > 0 ? ` · ${count} more in ${section}` : '';
}

async function actionSummary(data: ReportData): Promise<string> {
  if (data.errors.some(error => error.startsWith('Screener:'))) {
    return '- **Check the screener** before trading. Signals are unavailable.';
  }

  const exits = data.exits.filter(e => !e.protected);
  const protectedSignals = [...data.exits, ...data.warnings].filter(s => s.protected);
  const warnings = data.warnings.filter(w => !w.protected);
  const lines = [];

  if (exits.length) {
    const names = exits.length <= 2 ? exits.map(describe) : exits.map(e => e.symbol);
    lines.push(`- **Exit** ${names.join(', ')}`);
  } else {
    lines.push('- **Hold** · No actionable exits.');
  }

  if (protectedSignals.length) {
    const names = protectedSignals.slice(0, 3).map(s => s.symbol).join(', ');
    lines.push(`- **Keep** ${names}${overflow(protectedSignals.length - 3, 'signals below')}. Recheck after the 14-day hold.`);
  }

  if (warnings.length) {
    const focus = await prioritizeWarnings(warnings);
    lines.push(`- **Watch** ${focus.slice(0, WATCH_LIMIT).map(describe).join(', ')}${overflow(warnings.length - WATCH_LIMIT, 'Warning Signals')}`);
  }

  if (exits.length && !data.errors.some(error => error.startsWith('Entries:'))) {
    const candidates = data.entries.slice(0, Math.min(exits.length, 2));
    if (candidates.length) {
      lines.push(`- **Review replacements after exits** · ${candidates.map(e => `${e.symbol} (#${e.rank})`).join(', ')}`);
    }
  }

  return lines.join('\n');
}

export async function generateAISummary(data: ReportData): Promise<string> {
  const lines = [await actionSummary(data)];
  const asOf = (date: string) => date === data.date ? '' : ` (to ${date})`;
  const performance = data.performance ?? data.portfolio?.multiPeriod;
  if (performance) {
    const { oneWeek, oneMonth, mtd, ytd } = performance;
    const returns = Object.entries({ '7D': oneWeek, '30D': oneMonth, MTD: mtd, YTD: ytd })
      .map(([key, { portfolio: value }]) =>
        `${key} ${value == null ? '—' : (value > 0 ? '+' : '') + value.toFixed(2) + '%'}`);
    lines.push(`- **Portfolio${asOf(performance.asOf)}** · ${returns.join(' · ')}`);
  }
  const week = data.weeklyImpact;
  if (week) {
    const names = week.stocks.map(({ symbol, gain, points }) =>
      `${symbol} ${gain ? '+' : '-'}${points === 0 ? '<0.01' : points.toFixed(2)} pp`);
    lines.push(`- **7D impact${asOf(week.asOf)}** · ${names.join(', ') || 'No gains or losses'}`);
  }
  return lines.join('\n');
}
