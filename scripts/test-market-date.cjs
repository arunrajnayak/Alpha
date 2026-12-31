// Browser fixture for date input, nested overlays and Android Back.
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer');
const { build } = require('esbuild');

async function run() {
  const result = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client';
      import { useState } from 'react';
      import Dialog from '@mui/material/Dialog';
      import { MarketDatePicker } from '@/components/ui/MarketDatePicker';
      import { dismissTopOverlay } from '@/lib/mobile';
      import { todayISTYmd, utcMidnightOfISTDate } from '@/lib/tz';
      window.backOverlay = dismissTopOverlay;
      function Fixture() {
        const [date, setDate] = useState('2024-02-28');
        const [open, setOpen] = useState(true);
        return <Dialog open={open} onClose={() => setOpen(false)}>
          <form><MarketDatePicker label="Date" required value={date} onChange={setDate}/>
            <output>{todayISTYmd(utcMidnightOfISTDate(date))}</output>
          </form>
        </Dialog>
      }
      createRoot(document.getElementById('root')).render(<Fixture/>);
    ` },
    bundle: true, jsx: 'automatic', write: false, define: { 'process.env.NODE_ENV': '"production"' },
  });
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
    timeout: 120000, args: ['--no-sandbox'] });
  try {
    for (const timezone of ['Asia/Kolkata', 'America/Los_Angeles']) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.setViewport({ width: 384, height: 840, hasTouch: true });
      await page.emulateTimezone(timezone);
      await page.setContent('<!doctype html><div id="root"></div>');
      await page.addScriptTag({content: result.outputFiles[0].text});
      await page.waitForSelector('input');
      for (const [date, valid] of [['31/02/2024', false], ['29/02/2023', false], ['', false], ['29/02/2024', true]]) {
        await page.$eval('input', input => input.select());
        await page.keyboard.press('Backspace');
        await page.keyboard.type(date);
        assert.equal(await page.$eval('form', form => form.checkValidity()), valid, date);
      }
      assert.equal(await page.$eval('output', el => el.textContent), '2024-02-29');
      await page.click('[aria-label="Choose Date"]');
      await page.waitForSelector('.MuiPopover-root');
      assert.ok(await page.evaluate(() => window.backOverlay()));
      await page.waitForSelector('.MuiPopover-root', { hidden: true });
      assert.ok(await page.$('.MuiDialog-root'));
      await page.click('[aria-label="Choose Date"]');
      await page.waitForSelector('[aria-label="Next month"]');
      await page.click('[aria-label="Next month"]');
      await page.waitForSelector('[aria-label="Month"] option[value="2"]');
      await page.$$eval('.MuiPopover-root button', buttons => buttons.find(b => b.innerText === '1').click());
      await page.waitForSelector('.MuiPopover-root', { hidden: true });
      assert.equal(await page.$eval('output', el => el.textContent), '2024-03-01');
      assert.ok(await page.evaluate(() => window.backOverlay()));
      await page.waitForSelector('.MuiDialog-root', { hidden: true });
      assert.equal(await page.evaluate(() => window.backOverlay()), false);
      assert.deepEqual(errors, []);
      await page.close();
      console.log('Verified date entry, calendar and nested dismissal in', timezone);
    }
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
