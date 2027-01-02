// Run with node scripts/test-table-layout.cjs. No market or broker connection required.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { build } = require('esbuild');
const puppeteer = require('puppeteer');

async function run() {
  const from = resolve('src/app/globals.css');
  const css = await require('postcss')([require('@tailwindcss/postcss')()])
    .process(await readFile(from, 'utf8'), { from });
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client';
      import Movers from '@/components/market/IntradayDynamicsMovers';
      import TopMovers from '@/components/market/TopMovers';
      import Heatmap from '@/components/portfolio/MonthlyReturnsHeatmap';
      const stocks = Array.from({length: 10}, (_, i) => ({
        symbol: 'LONGSYMBOL' + i, dayHigh: 14123, dayLow: 10000, lastPrice: 12100,
        changePercent: 12.75, recoveryFromLowPct: 21, fallFromHighPct: 14.32, marketCap: 20000,
      }));
      createRoot(document.querySelector('main')).render(<>
        <section><TopMovers loading/><Movers loading/></section>
        <section><TopMovers topGainers={stocks} topLosers={stocks}/>
          <Movers topRecoveries={stocks} topFallers={stocks}/></section>
        <Heatmap data={[{date:'2025-03-15', dailyReturn:0.1234}]}/>
      </>);
    ` },
    plugins: [{
      name: 'local-links',
      setup(builder) {
        builder.onResolve({filter: /^next\/link$/}, () => ({path: 'link', namespace: 'fixture'}));
        builder.onLoad({filter: /.*/, namespace: 'fixture'}, () => ({contents: 'export default "a"'}));
      },
    }],
    bundle: true, jsx: 'automatic', write: false, define: { 'process.env.NODE_ENV': '"production"' },
  });
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
    headless: true, args: ['--no-sandbox'], timeout: 90000 });
  try {
    const widths = [320, 360, 375, 384, 390, 412, 430, 600, 640, 767, 768, 915, 1024, 1280, 1440, 1536, 1920, 2560];
    for (const hasTouch of [true, false]) {
      const page = await browser.newPage();
      // Changing touch emulation reloads the page. Set it before mounting the fixture.
      await page.setViewport({width: widths[0], height: 840, hasTouch});
      await page.setContent('<!doctype html><main class="page-frame"></main>');
      await page.addStyleTag({content: css.css});
      await page.addScriptTag({content: bundle.outputFiles[0].text});
      await page.waitForSelector('table tbody tr');
      for (const width of widths) {
        await page.setViewport({width, height: 840, hasTouch});
        const result = await page.evaluate(() => {
          const [pending, ready] = document.querySelectorAll('main > section');
          const heights = section => Array.from(section.children, el => el.offsetHeight);
          const columns = section => [...section.querySelectorAll('h3')].map(title => {
            const card = title.closest('section > div > div');
            const row = card.lastElementChild.firstElementChild;
            const start = row.getBoundingClientRect().left;
            return [...row.children].map(cell => Math.round(cell.getBoundingClientRect().left - start));
          });
          const months = Array.from(document.querySelectorAll('thead th'), th => th.offsetWidth).slice(1, -1);
          return {pending: heights(pending), ready: heights(ready), months,
            pendingColumns: columns(pending), readyColumns: columns(ready),
            linkHeight: Math.min(...[...ready.querySelectorAll('a')].map(link => link.offsetHeight)),
            overflow: document.documentElement.scrollWidth - innerWidth};
        });
        assert.equal(result.overflow, 0, 'page overflow at ' + width);
        // Compare the outer columns. The price column is content-sized.
        const edges = cards => cards.map(cells => [cells[0], cells[1], cells.at(-1)]);
        assert.deepEqual(edges(result.pendingColumns), edges(result.readyColumns), 'mover columns at ' + width);
        if (hasTouch) assert.ok(result.linkHeight >= 44, 'link height at ' + width);
        // Only phones get the new density. Keep the original non-touch desktop check.
        if (!hasTouch || width < 768) {
          assert.deepEqual(result.pending, result.ready, `mover heights at ${width}, touch=${hasTouch}`);
        }
        assert.equal(result.months.length, 12);
        assert.ok(Math.max(...result.months) - Math.min(...result.months) <= 1, 'month widths at ' + width);
      }
      await page.close();
    }
    console.log('Verified mover skeletons, monthly columns and overflow with touch and non-touch.');
  } finally { await browser.close(); }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
