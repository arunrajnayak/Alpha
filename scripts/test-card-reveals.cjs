// Run from the repository root with node scripts/test-card-reveals.cjs.
const assert = require('node:assert/strict');
const { build } = require('esbuild');
const puppeteer = require('puppeteer');

async function run() {
  const result = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client';
      import { useState } from 'react';
      import { CardReveals, ViewportCard } from '@/components/ui/CardReveals';
      import AnimatedBar from '@/components/ui/AnimatedBar';
      import InViewChart from '@/components/ui/InViewChart';
      import FinancialValue from '@/components/ui/FinancialValue';
      import RankingCard from '@/components/live/RankingCard';
      import TopMovers from '@/components/market/TopMovers';
      import { MainChartCards } from '@/components/portfolio/SummaryCards';

      function Fixture() {
        const [capture, setCapture] = useState(false);
        const [tick, setTick] = useState(0);
        window.capture = setCapture;
        window.tick = () => setTick(t => t+1);
        const items = ['ABC','XYZ'].map((symbol,i) => ({
          symbol, name: symbol, percentChange: tick+i, changePercent: tick+i, lastPrice: 100+i,
        }));
        if (tick % 2) items.reverse();
        return <CardReveals instant={capture}>
          <div className="grid">
            {[1,0,2,3,4,5,6].map(i => <ViewportCard key={i} id={'card'+i} style={{order:i}}>{i}</ViewportCard>)}
          </div>
          <div style={{height:800}}/>
          <div id="rank"><RankingCard kind="performance" items={items} downloading={capture}/></div>
          <TopMovers topGainers={items} topLosers={items}/>
          <div style={{height:800}}/>
          <MainChartCards chartData={[{totalEquity:200},{totalEquity:250}]} totalCurrentValue={250} totalInvested={200} currentNAV={120} currentDD={-1}/>
          <ViewportCard><button id="focus">Details</button></ViewportCard>
          <div style={{height:800}}/>
          <ViewportCard id="chart">
            <InViewChart forceVisible={capture} minHeight={100}><span id="plot">Chart</span></InViewChart>
            <AnimatedBar targetWidth={60} duration={120}/>
            <FinancialValue fromZero value={123+tick} snapshot={capture} duration={120} onEnd={() => window.counted = true}/>
          </ViewportCard>
          <div style={{height:500}}/>
        </CardReveals>
      }
      createRoot(document.getElementById('root')).render(<Fixture/>);
    ` },
    bundle: true, jsx: 'automatic', write: false, define: { "process.env": "{}", 'process.env.NODE_ENV': '"production"' },
  });
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
    headless: true, args: ['--no-sandbox'],
  });
  try {
    for (const width of [1280, 390]) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.setViewport({width, height: 540});
      await page.emulateMediaFeatures([{name:'prefers-reduced-motion', value:width === 390 ? 'reduce' : 'no-preference'}]);
      await page.setContent(`<!doctype html><style>
        .grid, .panel-grid { display:grid; grid-template-columns:repeat(2,1fr) }
        [data-reveal-card] { min-height:80px }
        @media (max-width:600px) { .grid, .panel-grid {grid-template-columns:1fr} }
      </style><div id="root"></div>`);
      // Record browser animation timings instead of sampling frames on a timer.
      await page.evaluate(() => {
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (frames, options) {
          if (frames.opacity && this.closest('[data-reveal-card]')) {
            (this.delays ??= []).push(Math.round(options.delay));
          }
          return animate.call(this, frames, options);
        };
        window.opacity = selector => Number(getComputedStyle(document.querySelector(selector)).opacity);
      });
      await page.addScriptTag({content: result.outputFiles[0].text});
      await page.waitForFunction(() => document.querySelector('#card5') && opacity('#card5') === 1, {timeout:5000});
      assert.deepEqual(errors, []);
      const delays = await page.evaluate(() => Array.from({ length: 6 }, (_,i) => document.getElementById('card'+i).delays));
      assert.deepEqual(delays, [[0],[50],[100],[150],[200],[250]]);
      if (width > 600) assert.deepEqual(await page.$eval('#card6', e => e.delays), [250]);
      assert.ok(await page.evaluate(() => opacity('#rank > div') < .01 && opacity('[data-motion-item]') < .01));
      await page.$eval('#rank', e => e.scrollIntoView());
      await page.waitForFunction(() => opacity('[data-motion-item]') === 1, {timeout:5000});
      assert.deepEqual(await page.$eval('#rank > div', e => e.delays), [0]);
      assert.deepEqual(await page.$$eval('[data-motion-item]', rows => rows.map(e => e.delays)), [[55],[73]]);
      await page.evaluate(() => window.tick());
      await page.waitForFunction(() => document.querySelector('#rank h4').textContent.includes('XYZ'));
      assert.equal(await page.$('#plot'), null);
      assert.ok(await page.evaluate(() => !window.counted));
      await page.evaluate(() => window.capture(true));
      await page.waitForFunction(() => document.querySelector('#plot') && opacity('#chart') === 1 && opacity('.panel-grid h2') === 1, {timeout:5000});
      await page.evaluate(() => window.capture(false));
      await page.waitForFunction(() => opacity('.panel-grid h2') < .01, {timeout:5000});
      await page.$eval('#focus', e => e.focus({preventScroll:true}));
      await page.waitForFunction(() => getComputedStyle(document.querySelector('#focus').parentElement).opacity === '1', {timeout:500});
      await page.$eval('.panel-grid', e => e.scrollIntoView());
      await page.waitForFunction(() => opacity('.panel-grid h2') === 1, {timeout:5000});
      assert.ok(await page.evaluate(() => !window.counted));
      assert.equal(await page.$eval('[data-sparkline] path[stroke]', e => e.getAttribute('stroke-dashoffset')), '0');
      assert.equal(await page.$eval('[data-animated-bar]', e => e.style.transform), 'scaleX(0)');
      await page.$eval('#chart', e => e.scrollIntoView());
      // Ticks arrive faster than the count-up duration. It must still finish.
      await page.evaluate(() => { window.timer = setInterval(window.tick, 60); });
      await page.waitForFunction(() => window.counted && document.querySelector('#plot') && opacity('#chart > div') === 1, {timeout:5000});
      await page.evaluate(() => { clearInterval(window.timer); scrollTo(0,0); });
      assert.equal(await page.$eval('[data-animated-bar]', e => e.style.transform), 'scaleX(1)');
      assert.ok(await page.$eval('#chart span[aria-label]', e => e.textContent === e.getAttribute('aria-label')));
      await page.waitForFunction(() => opacity('#card0') === 1);
      assert.deepEqual(await page.$eval('#card0', e => e.delays), [0]);
      assert.ok(await page.evaluate(() => document.querySelector('#plot') !== null));
      assert.deepEqual(await page.$eval('#rank > div', e => e.delays), [0]);
      assert.deepEqual(errors, []);
      console.log('Verified stagger, content, reordering, capture, focus and scroll-back at',width);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
