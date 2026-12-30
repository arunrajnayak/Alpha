// Run with node scripts/test-rebalance-ui.cjs. Bundle the actual UI with in-memory
// fixtures so no database, broker, trading credentials or market session are required.
const { build } = require('esbuild');
const { readFile } = require('node:fs/promises');
const puppeteer = require('puppeteer');
const assert = require('node:assert/strict');
const path = require('node:path');
const css = require('postcss');
const tailwind = require('@tailwindcss/postcss');

async function run() {
  const { outputFiles } = await build({
    stdin: { contents: `
      import { createRoot } from 'react-dom/client';
      import { ThemeProvider } from '@mui/material';
      import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
      import { colorVariables } from '@/lib/designTokens';
      import theme from '@/lib/theme';
      import Modal from '@/components/portfolio/RebalanceModal';
      for (const [key,value] of Object.entries(colorVariables)) document.documentElement.style.setProperty(key,value);
      const noop = async () => {};
      const holdings = ['RELIANCE','HDFCBANK','TATAMOTORS','BAJAJ-AUTO','INFY','ICICIBANK'].map((symbol, i) =>
        ({ symbol, quantity: 50 + 10*i, price: 100, sector: i%2 ? 'Finance' : 'Industry' }));
      const funds = { refetch: noop, data: { success:true, data:{ availableCash:5000, source:'live_balance',
        lastUpdated:new Date().toISOString(), rawCash:0, liveBalance:5000, collateralMargin:0, utilisedDebits:0, holdingSales:0, net:5000 }}};
      createRoot(document.getElementById('root')).render(<ThemeProvider theme={theme}><QueryClientProvider client={new QueryClient()}>
        <Modal currentHoldings={holdings} funds={funds} onRefreshHoldings={noop} onReconcile={noop} onClose={noop} />
      </QueryClientProvider></ThemeProvider>);
    `, resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, write: false, outfile: 'test.js', jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'fixtures', setup(builder) {
      builder.onResolve({ filter: /^@\/(app\/actions\/|context\/LiveDataContext)/ }, args => ({ path: args.path, namespace: 'fixture' }));
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `
        const noop = () => {};
        const context = { initialize:noop, subscribeToInstruments:noop, subscribeToPrices:noop, data:{ marketStatus:'OPEN' } };
        export const useLiveData = () => ({ ...context, privacyMode:!!window.privateMode });
        export const getStockMarketDepthAction = noop, getBrokerCashMetricsAction = noop, searchStocks = async () => [];
        export const getRebalanceQuotes = async symbols => {
          window.polls = (window.polls || 0) + 1;
          return symbols.map(symbol => ({ symbol, canonical:symbol, key:symbol, price:window.missing ? undefined : window.price || 100, tick:0.01 }));
        };
        export const getRebalancePreflightAction = async orders => ({success:true,data:{ orders, kiteApiKey:'mock', requiredMargin:0 }});
      ` }));
    }}],
  });
  const from = path.resolve('src/app/globals.css');
  const global = await css([tailwind()]).process(await readFile(from, 'utf8'), { from });
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
    args: ['--no-sandbox'], headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => { console.error(error); errors.push(error.message); });
    await page.setRequestInterception(true);
    page.on('request', r => r.respond({contentType:'text/html',body:'<!doctype html><div id="root"></div>'}));
    async function mount() {
      await page.goto('http://localhost/');
      await page.addStyleTag({ content: global.css + outputFiles.find(f => f.path.endsWith('.css')).text });
      await page.addScriptTag({ content: outputFiles.find(f => f.path.endsWith('.js')).text });
    }
    await mount();
    const geometry = () => page.$$eval('.rb-table tbody td', cells => cells.map(cell => {
      const { x, y, width, height } = cell.getBoundingClientRect();
      return [x, y, width, height];
    }));
    const click = text => page.evaluate(text => {
      const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes(text));
      if (!btn || btn.disabled) throw Error('Button unavailable ' + text);
      btn.click();
    }, text);
    const input = label => 'input[aria-label="' + label + '"]';
    async function edit(label, value) {
      await page.click(input(label), { clickCount:3 });
      await page.keyboard.type(value);
      await page.keyboard.press('Enter');
      await page.waitForFunction((sel, v) => document.querySelector(sel)?.value === v, {}, input(label), value);
    }
    async function layouts(name) {
      for (const width of [320,384,390,412,768,1024,1280,1440,1512,1920,2560]) {
        await page.setViewport({ width, height: 900 });
        await page.evaluate(() => { document.querySelector(".rb-body").scrollTop = 0; });
        await new Promise(resolve => setTimeout(resolve, 100));
        assert.ok(await page.$('.rb-body'), 'UI missing after resize');
        const overflow = await page.evaluate(() => [...document.querySelectorAll('.rb-body,.rb-frame,.rb-footer,.rb-section,.rb-table tr,.rb-scroll,.rb-account')]
          .filter(e => e.scrollWidth > e.clientWidth + 2).map(e => e.className));
        assert.deepEqual(overflow, [], name + ' overflow at ' + width + ' ' + overflow);
        const clipped = await page.$$eval('.rb-orders td .rb-input', controls => controls.filter(control => {
          const cell = control.closest('td').getBoundingClientRect();
          const rect = control.getBoundingClientRect();
          return rect.left < cell.left - 1 || rect.right > cell.right + 1;
        }).map(control => control.querySelector('input').getAttribute('aria-label')));
        assert.deepEqual(clipped, [], 'Order controls crossing cell boundaries at ' + width);
        if (process.env.SCREENSHOTS) await page.screenshot({path:path.join(process.env.SCREENSHOTS, name + width + '.png')});
      }
    }
    await page.waitForSelector(input('RELIANCE target quantity'), { timeout:5000 });
    await page.setViewport({width:1280,height:900});
    await new Promise(resolve => setTimeout(resolve, 250));
    await page.evaluate(() => Promise.all(document.querySelector('.rb-body').getAnimations().map(a => a.finished)));
    const before = await geometry();
    await edit('RELIANCE target quantity','61');
    assert.deepEqual(await geometry(), before, 'Editing a quantity shifted the table');
    await page.setViewport({width:390,height:900});
    const mobileTop = () => page.$$eval('.rb-symbol', nodes => nodes.map(node =>
      node.getBoundingClientRect().top + document.querySelector('.rb-body').scrollTop));
    await new Promise(resolve => setTimeout(resolve, 300));
    const mobileBefore = await mobileTop();
    await edit('HDFCBANK target quantity','49');
    assert.deepEqual(await mobileTop(), mobileBefore, 'Mobile stocks shifted after edit');
    await page.setViewport({width:1280,height:900});
    await page.waitForSelector('.rb-warning');
    await click('Target');
    assert.deepEqual(await page.$$eval('td.rb-symbol strong', rows => rows.slice(-2).map(r => r.textContent)), ['RELIANCE','HDFCBANK']);
    await layouts('plan');
    await click('Review orders ·');
    await page.waitForSelector(input('RELIANCE limit'));
    await edit('RELIANCE limit','101.25');
    await layouts('review');
    const baseline = await geometry();
    await page.evaluate(() => { window.price = 102; });
    await page.waitForFunction(() => document.querySelector('.rb-table').textContent.includes('102.00'), {timeout:7000});
    assert.deepEqual(await geometry(), baseline, 'Quote update moved review cells');
    assert.equal(await page.$eval(input('RELIANCE limit'), e => e.value), '101.25');
    assert.equal(await page.$eval('form:last-of-type button', b => b.disabled), false);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('form button')].at(-1).disabled), true);
    await page.click('input[type="checkbox"]');
    await page.waitForFunction(() => ![...document.querySelectorAll('form button')].at(-1).disabled);
    await page.evaluate(() => { window.missing = true; });
    await page.click('[aria-label="Refresh prices and funds"]');
    await page.waitForFunction(() => document.body.innerText.includes('Stale or missing'));
    assert.equal(await page.$eval(input('RELIANCE limit'), e => e.value), '101.25');
    await page.evaluate(() => { window.missing = false; });
    await page.click('[aria-label="Refresh prices and funds"]');
    await page.waitForFunction(() => !document.body.innerText.includes('Stale or missing'));
    await click('Fit to budget');
    await click('Apply changes');
    await page.waitForFunction(() => !document.querySelector('.rb-warning'));
    await page.waitForSelector("#rb-confirm", { hidden:true });
    await page.click('[aria-label="Remove RELIANCE"]');
    await mount();
    await page.waitForSelector(input('HDFCBANK limit'));
    assert.equal(await page.$(input('RELIANCE limit')), null);
    await page.click('[aria-label="Remove HDFCBANK"]');
    await page.waitForFunction(() => !document.querySelector('.rb-table'));
    await click('Restore RELIANCE');
    await page.waitForSelector(input('RELIANCE limit'));
    assert.equal(await page.$eval(input('RELIANCE limit'), e => e.value), '101.25');
    await page.evaluate(() => { window.privateMode = true; });
    await click('Back to plan');
    await page.waitForSelector(input('RELIANCE target quantity'));
    await page.setViewport({width:390,height:810});
    await page.click('[aria-label="Details for RELIANCE"]');
    assert.equal(await page.$eval(input('RELIANCE target quantity'), e => e.value), '••••');
    assert.equal(await page.evaluate(() => document.querySelector('.rb-account').textContent.includes('5,000')), false);
    await mount();
    await page.waitForSelector(input('RELIANCE target quantity'));
    assert.equal(await page.$eval(input('RELIANCE target quantity'), e => e.value), '61');
    await page.click('[aria-label="Reset plan"]');
    await page.waitForSelector('#rb-confirm');
    await page.click('[role="dialog"][aria-labelledby="rb-confirm"] button:last-child');
    await page.waitForFunction(() => !localStorage.getItem('rebalance-draft-v2'));
    assert.deepEqual(errors, []);
    console.log('Rebalance UI passed at eleven widths, including quote refresh, order edits, funding and removal.');
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
