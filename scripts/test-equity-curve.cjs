// node scripts/test-equity-curve.cjs
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { build } = require('esbuild');
const puppeteer = require('puppeteer');
const { format, parseISO, subMonths, differenceInCalendarDays } = require('date-fns');
require('tsx/cjs');
const { todayISTYmd } = require('../src/lib/tz.ts');

test('equity curve keeps every date through resizing and range changes', async t => {
  const count = 1250;
  const today = todayISTYmd();
  const dates = Array.from({ length: count }, (_, i) =>
    new Date(Date.parse(today) - (count - i - 1) * 86400000).toISOString().slice(0, 10));
  const { outputFiles } = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client';
      import EquityCurve from '@/components/portfolio/EquityCurve';
      const data = window.dates.map((date, i) => ({
        date, portfolioNAV: 100 + i, niftyNAV: 110 + i, nifty500Momentum50NAV: 120 + i,
        niftyMidcap100NAV: 130 + i, niftySmallcap250NAV: 140 + i, niftyMicrocap250NAV: 150 + i,
        investedCapital: 100, totalEquity: 100 + i,
      }));
      createRoot(document.getElementById('root')).render(<EquityCurve data={data} />);
    ` },
    bundle: true, write: false, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
  });
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
    headless: true, args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 800 });
  await page.setContent('<style>body{margin:0}div[class*="280px"]{height:380px}</style><div id="root"></div>');
  await page.evaluate(dates => { window.dates = dates; }, dates);
  await page.addScriptTag({ content: outputFiles[0].text });

  async function checkLines(width, expected) {
    await page.waitForFunction(w => document.querySelector('svg.recharts-surface')?.clientWidth === w &&
      document.querySelectorAll('.recharts-line-curve').length === 6, { timeout: 5000 }, width);
    // Monotone SVG curves have a move to the first date and a segment to each subsequent date.
    const counts = await page.$$eval('.recharts-line-curve', lines =>
      lines.map(line => line.getAttribute('d').match(/[MLC]/g).length));
    assert.deepEqual(counts, Array(6).fill(expected), 'observations per line at ' + width + 'px');
  }
  await checkLines(1200, count);
  await page.setViewport({ width: 390, height: 800 });
  await checkLines(390, count);

  // Keyboard navigation must reach interior dates even when multiple days share a pixel.
  await page.evaluate(() => document.querySelector('svg.recharts-surface').focus());
  for (const date of dates.slice(0, 3)) {
    if (date !== dates[0]) await page.keyboard.press('ArrowRight');
    await page.waitForFunction(label => document.querySelector('.recharts-tooltip-wrapper p')?.textContent === label,
      { timeout: 3000 }, format(parseISO(date), 'MMM dd, yyyy'));
  }

  async function selectRange(label) {
    await page.locator('::-p-text(' + label + ')').click();
    await page.waitForFunction(value =>
      document.querySelector('.alpha-segmented-btn[data-selected="true"]')?.textContent === value,
      { timeout: 3000 }, label);
  }
  await selectRange('1M');
  const end = parseISO(today);
  // Inclusive range plus the previous close used to rebase returns.
  await checkLines(390, differenceInCalendarDays(end, subMonths(end, 1)) + 2);
  await selectRange('ALL');
  await checkLines(390, count);
});
