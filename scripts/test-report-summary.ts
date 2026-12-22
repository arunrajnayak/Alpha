import { calculatePerformance, weeklyImpact } from '../src/lib/report/performance';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateAISummary } from '../src/lib/report/ai-summary';
import { buildReportEmail } from '../src/lib/report/email-template';
import type { ReportData, ExitCandidate } from '../src/lib/report/types';

const exit: ExitCandidate = {
  symbol: 'OUT', rank: 66, byRank: true, by50Dma: false, byDrawdownWarn: false,
  byDrawdown: false, byFilter: false, protected: false, isBE: false, isUnranked: false,
};
const report: ReportData = {
  date: '2026-06-01', portfolio: null, market: null, holdings: [], errors: [],
  exits: [], warnings: [], aiSummary: null,
  entries: ['FIRST', 'SECOND'].map((symbol, i) => ({
    symbol, rank: i + 1, compositeScore: 1, athProximityPct: 98,
    marketCapCategory: null, isNewEntrant: false,
  })),
};

test('quiet days and protected signals do not prompt replacements', async () => {
  assert.equal(await generateAISummary(report), '- **Hold** · No actionable exits.');
  const summary = await generateAISummary({ ...report, exits: [{ ...exit, protected: true }] });
  assert.match(summary, /Keep.*OUT.*14-day/);
  assert.doesNotMatch(summary, /FIRST|\*\*Exit/);
});

test('mixed signals produce four short email bullets and one replacement', async () => {
  const data = {
    ...report,
    exits: [{ ...exit, rank: 55, by50Dma: true, byDrawdownWarn: true },
      { ...exit, symbol: 'LOCKED', protected: true }],
    warnings: [{ ...exit, symbol: 'WATCH', rank: 60 }],
  };
  const aiSummary = await generateAISummary(data);
  assert.match(aiSummary, /Exit.*OUT \(rank 55, below 50 DMA, over 20% off peak\)/);
  assert.match(aiSummary, /Keep.*LOCKED/);
  assert.match(aiSummary, /Watch.*WATCH/);
  assert.match(aiSummary, /FIRST \(#1\)/);
  assert.doesNotMatch(aiSummary, /SECOND/);
  const { html } = buildReportEmail({ ...data, aiSummary });
  assert.match(html, /Daily brief/);
  assert.equal(html.match(/<li\b/g)?.length, 4);
});

test('failed screener does not suggest a hold or display unchecked entries', async () => {
  const data = { ...report, errors: ['Screener: timeout'] };
  const aiSummary = await generateAISummary(data);
  assert.match(aiSummary, /unavailable/);
  assert.doesNotMatch(buildReportEmail({ ...data, aiSummary }).html, /No exit signals|FIRST/);
});

test('Gemini can only select valid warning IDs', async t => {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'mock';
  t.after(() => {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  });
  let text = '[2,0]';
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ candidates: [{ content: { role: 'model', parts: [{ text }] } }] }));
  const warnings = ['AAA', 'BBB', 'CCC'].map(symbol => ({ ...exit, rank: 55, symbol }));
  const summary = await generateAISummary({ ...report, warnings });
  assert.match(summary, /CCC.*AAA.*1 more/);
  assert.doesNotMatch(summary, /BBB/);
  for (text of ['[0,0]', '[2,99]', 'Exit AAA']) {
    const fallback = await generateAISummary({ ...report, warnings });
    assert.match(fallback, /AAA.*BBB/);
    assert.doesNotMatch(fallback, /Exit AAA|CCC/);
  }
});

test('portfolio windows include the first trading day and use the preceding available close', async () => {
  const snapshot = (date: string, portfolioNAV: number) => ({
    date: new Date(date), portfolioNAV, niftyNAV: null, nifty500Momentum50NAV: null,
  });
  const performance = calculatePerformance([
    snapshot('2026-06-01', 110), snapshot('2026-05-29', 125),
    snapshot('2026-05-25', 100), snapshot('2026-05-01', 88),
    snapshot('2026-01-01', 90), snapshot('2025-12-31', 80),
  ]);
  assert.ok(performance);
  const portfolio = {
    dayGainPercent: 0, totalPnlPercent: 0, holdingsCount: 0, benchmarks: [],
    holdWarnExitCounts: { hold: 0, warning: 0, exit: 0 },
    topGainer: null, topLoser: null, multiPeriod: performance,
  };
  const aiSummary = await generateAISummary({ ...report, portfolio });
  assert.match(aiSummary, /7D \+10.00% · 30D \+25.00% · MTD -12.00% · YTD \+37.50%/);
  const { html } = buildReportEmail({ ...report, portfolio, aiSummary });
  assert.match(html, />MTD<\/td>/);
  assert.match(html, /Daily brief.*Hold.*Portfolio.*7D/s);
  assert.equal(calculatePerformance([]), null);
  const partial = calculatePerformance([snapshot('2026-05-29', 110), snapshot('2026-05-22', 0)]);
  assert.equal(partial?.oneWeek.portfolio, null);
  assert.match(await generateAISummary({ ...report, performance: partial }), /to 2026-05-29.*7D —/);
});

test('7D impact shows at most two leaders on each side, ranked by trading P&L', async () => {
  const stocks = [0, 10, -40, 20, -30, 50, -10].map(pnl => ({
    symbol: 'S' + pnl, pnl, portfolioImpactPct: pnl / 100,
  }));
  const impact = weeklyImpact(report.date, stocks);
  const summary = await generateAISummary({ ...report, weeklyImpact: impact });
  assert.match(summary, /7D impact.*S50 \+0.50 pp, S20 \+0.20 pp, S-40 -0.40 pp, S-30 -0.30 pp/);
  assert.doesNotMatch(summary, /S0|S10|S-10/);
  const gains = weeklyImpact('2026-05-29', stocks.slice(0, 2));
  const partial = await generateAISummary({ ...report, weeklyImpact: gains, errors: ['Screener: timeout'] });
  assert.match(partial, /Check the screener.*7D impact \(to 2026-05-29\).*S10 \+0.10 pp/s);
  assert.equal(gains.stocks.length, 1);
});
