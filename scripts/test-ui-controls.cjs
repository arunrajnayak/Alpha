// Run with node scripts/test-ui-controls.cjs. Uses a synthetic toolbar and prices.
const { build } = require('esbuild');
const { readFile } = require('node:fs/promises');
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer');
const path = require('node:path');

async function run() {
  const from = path.resolve('src/app/globals.css');
  const css = await require('postcss')([require('@tailwindcss/postcss')()])
    .process(await readFile(from, 'utf8'), { from });
  const result = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client';
      import { useState } from 'react';
      import { ThemeProvider } from '@mui/material/styles';
      import Button from '@mui/material/Button';
      import ToggleButton from '@mui/material/ToggleButton';
      import theme from '@/lib/theme';
      import { colorVariables } from '@/lib/designTokens';
      import { SegmentedControl } from '@/components/ui/SegmentedControl';
      import { usePhoneLayout } from '@/hooks/usePhoneLayout';
      import LiveValue from '@/components/live/LiveValue';
      for (const [name,value] of Object.entries(colorVariables)) document.documentElement.style.setProperty(name,value);
      function Fixture() {
        const phone = usePhoneLayout();
        const [view, select] = useState(0);
        const [capture, setCapture] = useState(false);
        return <ThemeProvider theme={theme}>
          <main data-phone={phone} className="page-frame page-stack">
            <h1 className="page-title gradient-text">Portfolio</h1>
            <div className="page-toolbar">
              <Button variant="contained" onClick={() => setCapture(v => !v)}>Capture</Button>
              <SegmentedControl exclusive value={view} onChange={(_,next) => next != null && select(next)}>
                {['Current', 'Historical'].map((label,i) => <ToggleButton key={i} value={i}>{label}</ToggleButton>)}
              </SegmentedControl>
            </div>
            <div style={{ maxWidth: 210 }}>
              <SegmentedControl size="small" exclusive value={view} onChange={(_,next) => next != null && select(next)}>
                {['All', 'Large', 'Mid', 'Small', 'Micro', 'Nano'].map((label,i) => <ToggleButton key={i} value={i}>{label}</ToggleButton>)}
              </SegmentedControl>
            </div>
            <div id="price" className="metric-value"><LiveValue format="pnl" value={view ? -1234567 : 501} downloading={capture}/></div>
          </main>
        </ThemeProvider>
      }
      createRoot(document.getElementById('root')).render(<Fixture/>);
    ` },
    bundle: true, jsx: 'automatic', write: false, define: { 'process.env.NODE_ENV': '"production"' },
  });
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
    headless: true, timeout: 120000, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(90000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const viewports = [
      [360, true], [384, true], [390, false], [412, true],
      [767, false], [768, true], [915, true],
      [1024, false], [1280, false], [1366, false], [1440, false], [1512, false],
      [1535, false], [1536, false], [1728, false], [1920, false], [2560, false],
    ];
    for (const [width, touch] of viewports) {
      await page.setViewport({width, height: 840, hasTouch: touch});
      await page.emulateMediaFeatures([{name:'prefers-reduced-motion', value: touch ? 'reduce' : 'no-preference'}]);
      await page.setContent('<!doctype html><div id="root"></div>');
      await page.addStyleTag({content: css.css});
      await page.addScriptTag({content: result.outputFiles[0].text});
      await page.waitForSelector('.segmented-indicator');
      await page.waitForSelector('main[data-phone="' + (width < 768) + '"]');
      const frame = await page.$eval('main', el => {
        const style = getComputedStyle(el);
        return [el.offsetWidth, el.offsetLeft, parseFloat(style.paddingLeft), parseFloat(style.paddingRight), parseFloat(style.gap)];
      });
      const maxWidth = Math.min(width, 1792);
      const gutter = width < 768 ? Math.min(12, Math.max(8, (width - 280) / 10)) : Math.min(64, Math.max(20, width / 8 - 112));
      assert.deepEqual(frame, [maxWidth, (width - maxWidth) / 2, gutter, gutter, width < 768 ? 8 : width < 1536 ? 16 : 24]);
      const sizes = await page.$$eval('.MuiButton-root,.MuiToggleButtonGroup-root', nodes =>
        nodes.map(n => [n.offsetHeight, getComputedStyle(n).borderRadius]));
      const height = touch ? 44 : width < 768 ? 36 : 40;
      assert.deepEqual(sizes, [[height,'8px'],[height,'8px'],[touch ? 44 : 32,'8px']], String(width) + JSON.stringify(sizes));
      const group = '.MuiToggleButtonGroup-root';
      await page.evaluate(selector => {
        const buttons = document.querySelectorAll(selector)[1].querySelectorAll('button');
        buttons[2].click();
        buttons[5].click();
      },group);
      await page.waitForFunction(selector => {
        const strip = document.querySelectorAll(selector)[1];
        const active = strip.querySelector('.Mui-selected');
        return active?.textContent === 'Nano' && strip.scrollLeft > 0 &&
          active.getBoundingClientRect().right <= strip.getBoundingClientRect().right + 1;
      }, {}, group);
      const info = await page.$$eval(group, nodes => nodes.map(node => getComputedStyle(node).maskImage));
      assert.ok(info.every(mask => mask.includes('gradient')));
      await page.waitForSelector('#price [aria-label*="12,34,567"]');
      await page.$$eval(group, nodes => { nodes[1].scrollLeft = 0; });
      await page.click('.MuiButton-root');
      await page.waitForFunction(() => document.querySelector('#price').textContent.includes('12,34,567'));
      assert.equal(await page.$('#price [aria-label]'), null);
      assert.equal(await page.$$eval(group, nodes => nodes[1].scrollLeft), 0);
      console.log('Verified toolbar, overflow selection and settled capture', width, sizes);
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
