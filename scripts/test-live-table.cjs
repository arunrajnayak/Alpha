// Run with node scripts/test-live-table.cjs. No brokerage or database connection.
const assert = require('node:assert/strict');
const { build } = require('esbuild');
const puppeteer = require('puppeteer');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const postcss = require('postcss');
const tailwind = require('@tailwindcss/postcss');

async function run() {
  const { outputFiles } = await build({
    stdin: { contents: `
      import { createRoot } from 'react-dom/client';
      import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
      import Table from '@/components/live/LiveStockDynamicsTable';
      const root = createRoot(document.getElementById('root'));
      const client = new QueryClient();
      window.mount = count => {
        const holdings = Array.from({length: count}, (_, i) => ({
          symbol: 'STOCK' + String(i).padStart(3, '0'), currentPrice: 100 + i,
          dayChangePercent: i / 10, previousClose: 100, dayLow: 98, dayHigh: 220,
        }));
        root.render(<QueryClientProvider client={client}>
          <Table holdings={holdings} marketStatus="OPEN" />
        </QueryClientProvider>);
      };
    `, loader: 'tsx', resolveDir: process.cwd() },
    bundle: true, write: false, minify: true, jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  const from = path.resolve('src/app/globals.css');
  const global = await postcss([tailwind()]).process(await readFile(from, 'utf8'), { from });
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/chromium', args: ['--no-sandbox'], headless: true,
  });
  try {
    for (const width of [390, 1440]) {
      const page = await browser.newPage();
      const errors = [];
      const batches = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.setViewport({ width, height: 850 });
      await page.setRequestInterception(true);
      page.on('request', request => {
        const url = new URL(request.url());
        if (url.pathname === '/api/live/sparklines') {
          const symbols = url.searchParams.get('symbols').split(',');
          batches.push(symbols);
          const sparklines = Object.fromEntries(symbols.map(s => [s, [100, 103, 106]]));
          return request.respond({ contentType: 'application/json', body: JSON.stringify({ sparklines }) });
        }
        return request.respond({ contentType: 'text/html', body: '<!doctype html><div id="root"></div>' });
      });
      await page.goto('http://localhost/');
      await page.addStyleTag({ content: global.css });
      await page.addScriptTag({ content: 'window.process={env:{NODE_ENV:"production"}};' + outputFiles[0].text });
      await page.evaluate(() => window.mount(100));
      const hasRow = symbol => page.waitForFunction(s => Array.from(document.querySelectorAll('tbody tr'))
        .some(tr => tr.querySelector('a')?.textContent === s && tr.querySelector('polyline')), { timeout: 5000 }, symbol);
      await hasRow('STOCK099');
      const rows = await page.$$eval('tbody a', els => els.length);
      const cells = await page.$$eval('tbody *', els => els.length);
      assert.ok(rows >= 4 && rows <= 12, 'expected a small visible window, got ' + rows);
      assert.ok(batches.flat().length <= 12);
      assert.ok(batches.length <= 2);
      console.log({ width, rows, cells, requested: batches.flat().length, batches: batches.length });
      await page.$eval('[data-virtuoso-scroller]', el => { el.scrollTop = el.scrollHeight; });
      await hasRow('STOCK000');
      await page.$eval('thead th:first-child button', btn => btn.click());
      await page.waitForFunction(() => document.querySelector('thead th')?.getAttribute('aria-sort') === 'descending');
      await page.$eval('thead th:first-child button', btn => btn.click());
      await page.waitForFunction(() => document.querySelector('thead th')?.getAttribute('aria-sort') === 'ascending');
      await hasRow('STOCK099');
      assert.equal(batches.flat().filter(s => s === 'STOCK099').length, 1);
      await page.evaluate(() => window.mount(4));
      await page.waitForFunction(() => document.querySelectorAll('tbody a').length === 4);
      await hasRow('STOCK003');
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
