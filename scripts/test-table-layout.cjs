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
    const page = await browser.newPage();
    await page.setContent('<!doctype html><main class="page-frame"></main>');
    await page.addStyleTag({content: css.css});
    await page.addScriptTag({content: bundle.outputFiles[0].text});
    await page.waitForSelector('table tbody tr');
    for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
      await page.setViewport({width, height: 840});
      const result = await page.evaluate(() => {
        const [pending, ready] = document.querySelectorAll('main > section');
        const heights = section => Array.from(section.children, el => el.offsetHeight);
        const months = Array.from(document.querySelectorAll('thead th'), th => th.offsetWidth).slice(1, -1);
        return {pending: heights(pending), ready: heights(ready), months,
          overflow: document.documentElement.scrollWidth - innerWidth};
      });
      assert.equal(result.overflow, 0, 'page overflow at ' + width);
      assert.deepEqual(result.pending, result.ready, 'mover heights at ' + width);
      assert.equal(result.months.length, 12);
      assert.ok(Math.max(...result.months) - Math.min(...result.months) <= 1, 'month widths at ' + width);
    }
    console.log('Verified mover skeletons, monthly columns and page width at seven sizes.');
  } finally { await browser.close(); }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
